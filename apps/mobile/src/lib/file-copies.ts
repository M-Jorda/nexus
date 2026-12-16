import { isAxiosError } from 'axios';
import { database } from '../offline/database';
import { canReachPc } from '../offline/can-reach-pc';
import { filesApi } from '../api/files.api';

// Mel, 2026-10-12 — « garder une copie sur le PC, toujours »: a file joined
// to the assistant or shared to NEXUS is read here, kept on the phone, and
// its copy waits in this list until the PC has it (sent after a sync, so
// its note is there first: the PC then never reads it twice).

const KEY = 'files.copies';

export interface FileCopy {
  id: string;
  uri: string;
  name: string;
  mimeType: string;
  noteId: string | null;
}

async function read(): Promise<FileCopy[]> {
  const raw = await database.localStorage.get<string>(KEY).catch(() => null);
  try {
    const value: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? (value as FileCopy[]) : [];
  } catch {
    return [];
  }
}

async function write(copies: FileCopy[]): Promise<void> {
  await database.localStorage.set(KEY, JSON.stringify(copies)).catch(() => undefined);
}

export async function pendingFileCopies(): Promise<number> {
  return (await read()).length;
}

export async function queueFileCopy(copy: FileCopy): Promise<void> {
  await write([...(await read()).filter((item) => item.id !== copy.id), copy]);
  void flushFileCopies();
}

let flushing: Promise<void> | null = null;
export function flushFileCopies(): Promise<void> {
  flushing ??= (async () => {
    try {
      if (!canReachPc()) return;
      for (const copy of await read()) {
        try {
          await filesApi.upload(copy);
        } catch (err) {
          const status = isAxiosError(err) ? err.response?.status : undefined;
          // Its note not on the PC yet (409), or no answer: the next sync.
          if (status === undefined || status === 409 || status >= 500) continue;
          // Refused for good (too large…): not kept forever in the list.
          console.warn(`file copy ${copy.name} refused (${status})`);
        }
        await write((await read()).filter((item) => item.id !== copy.id));
      }
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

// Its note undone before the copy left: nothing will ever take it (one
// already on the PC stays there — a copy is always kept).
export async function dropFileCopy(id: string): Promise<void> {
  await write((await read()).filter((item) => item.id !== id));
}
