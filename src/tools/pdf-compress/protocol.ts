import type { CompressionResult, DocumentInfo, Progress } from "./operations";
export type Job = { kind: "inspect"; file: File } | { kind: "compress"; file: File; target: number | null };
export type Input = Job | { kind: "encoded"; bytes?: Uint8Array };
export type Reply = { kind: "info"; info: DocumentInfo } | { kind: "result"; result: CompressionResult }
  | { kind: "encode"; bytes: Uint8Array; width: number; height: number; quality: number }
  | { kind: "progress"; progress: Progress } | { kind: "error"; message: string };
