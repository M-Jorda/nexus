import { join } from 'node:path'

// Shared between routes/ai/transcribe.ts (online multipart upload) and
// sync-service.ts (offline-queued audio arriving via POST /api/v1/sync) —
// both paths write into the same directory the transcription worker reads
// from, so they must never drift apart.
export const UPLOADS_DIR = join(process.cwd(), 'uploads', 'audio')
