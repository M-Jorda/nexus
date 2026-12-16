import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
// SDK 54+: the classic functions live in /legacy.
import * as FileSystem from 'expo-file-system/legacy';
import { create } from 'zustand';
import type { AudioTrack } from '../api/audio.api';
import { database } from '../offline/database';
import { useUiStore } from '../store/ui.store';

// Mel, 2026-11-06 — Savoir's audios: one player for the whole app, so a
// listen goes on when Mel leaves the Audio tab, the app (background) or the
// screen (lock screen). Where each audio was left is kept on the phone and
// taken up again; an audio can be kept on the phone to listen offline.

const DIR = `${FileSystem.documentDirectory}audio/`;
const POSITIONS_KEY = 'audio.positions';
export const RATES = [1, 1.25, 1.5, 1.75, 2, 0.75];

// A downloaded audio's file: a hash of its id (folder and title can hold any
// character), with its extension.
export function localUri(id: string): string {
  let hash = 5381;
  for (let i = 0; i < id.length; i++) hash = ((hash * 33) ^ id.charCodeAt(i)) >>> 0;
  const extension = /\.\w+$/.exec(id)?.[0] ?? '';
  return `${DIR}${hash.toString(16)}${extension}`;
}

export interface Position {
  at: number;
  duration: number;
  done?: boolean;
}

interface AudioState {
  current: (AudioTrack & { section: string | null }) | null;
  rate: number;
  positions: Record<string, Position>;
  downloaded: Record<string, boolean>;
  // 0..1 while downloading.
  progress: Record<string, number>;
}

export const useAudioStore = create<AudioState>(() => ({
  current: null,
  rate: 1,
  positions: {},
  downloaded: {},
  progress: {},
}));

let player: AudioPlayer | null = null;
let lastSaved = 0;

function savePositions(): void {
  void database.localStorage
    .set(POSITIONS_KEY, JSON.stringify(useAudioStore.getState().positions))
    .catch(() => undefined);
}

function remember(id: string, position: Position): void {
  useAudioStore.setState((state) => ({ positions: { ...state.positions, [id]: position } }));
}

function onStatus(status: AudioStatus): void {
  const current = useAudioStore.getState().current;
  if (!current || !status.isLoaded) return;
  if (status.didJustFinish) {
    remember(current.id, { at: 0, duration: status.duration, done: true });
    savePositions();
    return;
  }
  // Every 5 s of listening, and at each pause.
  if (Math.abs(status.currentTime - lastSaved) >= 5 || (!status.playing && status.currentTime !== lastSaved)) {
    lastSaved = status.currentTime;
    const before = useAudioStore.getState().positions[current.id];
    remember(current.id, { at: status.currentTime, duration: status.duration, done: before?.done });
    savePositions();
  }
}

export function audioPlayer(): AudioPlayer {
  if (!player) {
    player = createAudioPlayer(null, { updateInterval: 500 });
    player.addListener('playbackStatusUpdate', onStatus);
  }
  return player;
}

// Read once: the positions and which audios are on the phone.
export async function loadAudioState(tracks: AudioTrack[]): Promise<void> {
  const raw = await database.localStorage.get<string>(POSITIONS_KEY).catch(() => null);
  const downloaded: Record<string, boolean> = {};
  for (const track of tracks) {
    const info = await FileSystem.getInfoAsync(localUri(track.id)).catch(() => null);
    if (info?.exists) downloaded[track.id] = true;
  }
  useAudioStore.setState({ downloaded, ...(raw ? { positions: JSON.parse(raw) as Record<string, Position> } : {}) });
}

async function whenLoaded(audio: AudioPlayer): Promise<void> {
  for (let i = 0; i < 60 && !audio.isLoaded; i++) await new Promise((resolve) => setTimeout(resolve, 250));
}

// Plays an audio, from where it was left; the one playing: pause / go on.
export async function playTrack(track: AudioTrack, section: string | null): Promise<void> {
  const audio = audioPlayer();
  const { current, downloaded, positions, rate } = useAudioStore.getState();
  if (current?.id === track.id) {
    if (audio.playing) audio.pause();
    else audio.play();
    return;
  }
  await setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: 'doNotMix',
    allowsRecording: false,
  });
  const uri = downloaded[track.id] ? localUri(track.id) : `${useUiStore.getState().pcBaseUrl ?? ''}${track.url}`;
  useAudioStore.setState({ current: { ...track, section } });
  audio.replace({ uri, name: track.title });
  await whenLoaded(audio);
  const left = positions[track.id];
  const from = left && !left.done && left.at < left.duration - 5 ? left.at : 0;
  lastSaved = from;
  if (from > 0) await audio.seekTo(from);
  audio.setPlaybackRate(rate);
  audio.play();
  audio.setActiveForLockScreen(
    true,
    { title: track.title, artist: section ?? 'NEXUS', albumTitle: 'NEXUS' },
    { showSeekBackward: true, showSeekForward: true },
  );
}

export function skip(seconds: number): void {
  const audio = audioPlayer();
  const to = Math.max(0, Math.min(audio.currentTime + seconds, audio.duration || Infinity));
  void audio.seekTo(to);
}

export function seek(seconds: number): void {
  void audioPlayer().seekTo(seconds);
}

export function nextRate(): void {
  const rate = RATES[(RATES.indexOf(useAudioStore.getState().rate) + 1) % RATES.length];
  useAudioStore.setState({ rate });
  audioPlayer().setPlaybackRate(rate);
}

export async function download(track: AudioTrack): Promise<boolean> {
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
  const target = localUri(track.id);
  const setProgress = (value: number | null) =>
    useAudioStore.setState((state) => {
      const progress = { ...state.progress };
      if (value === null) delete progress[track.id];
      else progress[track.id] = value;
      return { progress };
    });
  setProgress(0);
  try {
    const result = await FileSystem.createDownloadResumable(
      `${useUiStore.getState().pcBaseUrl ?? ''}${track.url}`,
      `${target}.part`,
      {},
      ({ totalBytesWritten, totalBytesExpectedToWrite }) =>
        setProgress(totalBytesWritten / (totalBytesExpectedToWrite || track.size || 1)),
    ).downloadAsync();
    if (!result || result.status !== 200) throw new Error(`HTTP ${result?.status}`);
    await FileSystem.moveAsync({ from: `${target}.part`, to: target });
    useAudioStore.setState((state) => ({ downloaded: { ...state.downloaded, [track.id]: true } }));
    return true;
  } catch {
    await FileSystem.deleteAsync(`${target}.part`, { idempotent: true }).catch(() => undefined);
    return false;
  } finally {
    setProgress(null);
  }
}

export async function removeDownload(id: string): Promise<void> {
  await FileSystem.deleteAsync(localUri(id), { idempotent: true });
  useAudioStore.setState((state) => {
    const downloaded = { ...state.downloaded };
    delete downloaded[id];
    return { downloaded };
  });
}

// Sign out: silence, and the downloads go with the account.
export async function forgetAudio(): Promise<void> {
  if (player) {
    player.pause();
    player.setActiveForLockScreen(false);
  }
  useAudioStore.setState({ current: null, positions: {}, downloaded: {}, progress: {} });
  await FileSystem.deleteAsync(DIR, { idempotent: true }).catch(() => undefined);
}
