export type PageStatus = 'ok' | 'needs_text' | 'low_confidence' | 'unreadable';
export type TextOrigin = 'embedded' | 'manual' | 'pasted' | 'mock' | 'ai' | 'ocr' | 'demo' | 'none';

export interface Source {
  id: string;
  unitId: string;
  title: string;
  kind: 'pdf' | 'images' | 'text' | 'mixed' | 'document';
  /** SHA-256 of the original file bytes (or text), for duplicate detection. */
  checksum: string;
  originalBlobIds: string[];
  fileNames: string[];
  teacher?: string;
  note?: string;
  demo?: boolean;
  /** Bumped by "Start over": the next question run is a fresh one. */
  round?: number;
  /** A long file covering several units: which pages belong to which unit (page numbers, inclusive). */
  /** Came as a ready-made question set: nothing to read or write. */
  readyMade?: boolean;
  sections?: { unitId: string; from: number; to: number }[];
  /** Claude's limit was reached part way: the app carries on by itself once Claude is available again. */
  waiting?: { since: string; message: string; pagesLeft: number };
  createdAt: string;
  updatedAt: string;
}

export interface SourcePage {
  id: string;
  sourceId: string;
  /** Logical 1-based order within the source. Stable once created. */
  index: number;
  printedPage?: string;
  imageBlobId?: string;
  rotation: 0 | 90 | 180 | 270;
  text: string;
  textOrigin: TextOrigin;
  status: PageStatus;
  confidence?: number;
  checksum?: string;
  revision: number;
  warnings?: string[];
  /** Has real text, but a large picture too (a table or diagram the text doesn't include). */
  mixed?: boolean;
}

export type JobStage = 'queued' | 'extracting' | 'generating' | 'review' | 'cancelled' | 'error';

export interface IngestionJob {
  id: string;
  idempotencyKey: string;
  sourceId: string;
  unitId: string;
  providerId: string;
  promptVersion: string;
  stage: JobStage;
  pagesExtracted: string[];
  pagesGenerated: string[];
  draftIds: string[];
  errors: string[];
  cancelRequested?: boolean;
  /** Set when the writer's limit stopped this run before every page was done. */
  paused?: string;
  /** What answer keys did to questions that were already there. */
  keyed?: { confirmed: number; corrected: number };
  createdAt: string;
  updatedAt: string;
}
