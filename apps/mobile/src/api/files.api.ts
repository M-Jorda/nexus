import * as FileSystem from 'expo-file-system/legacy';
import type { ApiResponse } from '@nexus/types';
import { apiClient, unwrap } from './client';
import { useAuthStore } from '../store/auth.store';
import { useUiStore } from '../store/ui.store';

// Mel, 2026-10-12 — the files kept on the PC (apps/api routes/files): the
// phone's copies go there, the web page's come back from there.
export interface StoredFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  source: 'phone' | 'web';
  noteId: string | null;
  readAt: string | null;
  createdAt: string;
}

export const filesApi = {
  list: async (): Promise<StoredFile[]> => unwrap((await apiClient.get<ApiResponse<StoredFile[]>>('/files')).data),

  // The fields before the file (the route reads them first). `noteId`: read
  // on the phone already — the PC keeps it without reading it again.
  upload: async (input: { id: string; uri: string; name: string; mimeType: string; noteId: string | null }) => {
    const form = new FormData();
    form.append('id', input.id);
    form.append('source', 'phone');
    if (input.noteId) form.append('noteId', input.noteId);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    form.append('file', { uri: input.uri, name: input.name, type: input.mimeType } as any);
    return unwrap((await apiClient.post<ApiResponse<StoredFile>>('/files', form, { timeout: 120_000 })).data);
  },

  // Into the phone's cache, to open it. The list just before refreshed the
  // session if it needed.
  download: async (file: StoredFile): Promise<string> => {
    const base = useUiStore.getState().pcBaseUrl;
    const token = useAuthStore.getState().accessToken;
    const dir = `${FileSystem.cacheDirectory}nexus-files/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
    const target = `${dir}${file.id}-${file.name.replace(/[^\w.\- ]+/g, '_')}`;
    const result = await FileSystem.downloadAsync(`${base}/api/v1/files/${file.id}/download`, target, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (result.status !== 200) throw new Error(`download ${result.status}`);
    return result.uri;
  },
};
