export interface GenerateEmbeddingsJob {
  entityType: 'note' | 'dream'
  entityId: string
}

export interface TranscribeAudioJob {
  noteId: string
  audioPath: string
  userId: string
}

export interface SyncGraphNodeJob {
  entityType: 'note' | 'dream'
  entityId: string
  operation: 'upsert' | 'delete'
}

export interface ComputeGraphEdgesJob {
  entityType: 'note' | 'dream'
  entityId: string
}

export interface ChatQueryJob {
  chatQueryId: string
  userId: string
  question: string
}

// Story 17.2 — the AI sorts one note into Mémoire Items.
export interface SortNoteJob {
  noteId: string
}
