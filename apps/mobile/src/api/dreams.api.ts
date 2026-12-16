// A dream's editable fields (the form; offline/notes-repo.ts writes them).
export interface DreamInput {
  title?: string | undefined;
  narrative: string;
  emotions: string[];
  symbols: string[];
  clarityRating?: number | undefined;
}
