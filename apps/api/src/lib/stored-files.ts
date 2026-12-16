import { join } from 'node:path'

// Mel, 2026-10-12 — « garder une copie sur le PC, toujours »: every file
// passed through NEXUS lands here (docker-compose mounts the repo's
// fichiers/ folder on it), named by its id — never by the name sent, so a
// name can't point outside the folder.
export const FILES_DIR = process.env.NEXUS_FILES_DIR ?? join(process.cwd(), 'files')

// The extension kept on disk: letters and digits only, a few characters.
export function safeExtension(name: string): string {
  const match = /\.([a-z0-9]{1,8})$/i.exec(name.trim())
  return match ? `.${match[1]!.toLowerCase()}` : ''
}

export function storedPath(id: string, name: string): string {
  return join(FILES_DIR, `${id}${safeExtension(name)}`)
}
