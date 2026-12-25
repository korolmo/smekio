import type { Receiver } from "./transfer";
export interface Screen {
  activate(host: HTMLElement): void;
  suspend(): void;
  dispose(): void;
  receive?: Receiver;
  legacyOpen?(blob: Blob, name: string, signal: AbortSignal): Promise<void>;
}
const tools = {
  "pdf-merge": async () => (await import("../tools/document-pdf/screen")).createDocumentPdf("merge"),
  "pdf-split": async () => (await import("../tools/document-pdf/screen")).createDocumentPdf("split"),
  scanner: async () => (await import("../tools/scanner/screen")).createScanner(),
  hide: async () => (await import("../tools/hide/screen")).createHide(),
  resize: async () => (await import("../tools/resize/screen")).createResize(),
  "photo-pdf": async () => (await import("../tools/photo-pdf/screen")).createPdf(),
  compress: async () => (await import("../tools/compress/screen")).createCompression(),
  measure: async () => (await import("../tools/measure/screen")).createMeasureScreen(),
};
export type Id = keyof typeof tools;
export function isTool(id: unknown): id is Id {
  return typeof id === "string" && Object.hasOwn(tools, id);
}
export const registry = {
  ...tools,
  tools: async () => (await import("./workshop")).createWorkshop(),
};
export type Route = keyof typeof registry;
export function isRoute(id: string): id is Route {
  return id === "tools" || isTool(id);
}
