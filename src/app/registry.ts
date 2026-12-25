import type { Requirements } from "../tools/requirements/conditions";
import type { PhotoTask } from "./photo-task";
import type { Receiver } from "./transfer";
export interface Screen {
  activate(host: HTMLElement): void;
  suspend(): void;
  dispose(): void;
  receive?: Receiver;
  photoTask?: PhotoTask;
  setSearchRequirements?(value: Requirements): void;
  setSearchLimit?(kb: number): void;
  legacyOpen?(blob: Blob, name: string, signal: AbortSignal): Promise<void>;
}
const tools = {
  products: async () => (await import("../tools/products/screen")).createProducts(),
  "remove-bg": async () => (await import("../tools/remove-bg/screen")).createRemoveBg(),
  ocr: async () => (await import("../tools/ocr/screen")).createOcr(),
  "pdf-compress": async () => (await import("../tools/pdf-compress/screen")).createPdfCompression(),
  "pdf-merge": async () => (await import("../tools/document-pdf/screen")).createDocumentPdf("merge"),
  "pdf-split": async () => (await import("../tools/document-pdf/screen")).createDocumentPdf("split"),
  scanner: async () => (await import("../tools/scanner/screen")).createScanner(),
  hide: async () => (await import("../tools/hide/screen")).createHide(),
  resize: async () => (await import("../tools/resize/screen")).createResize(),
  "photo-pdf": async () => (await import("../tools/photo-pdf/screen")).createPdf(),
  compress: async () => (await import("../tools/compress/screen")).createCompression(),
  requirements: async () => (await import("../tools/requirements/screen")).createRequirements(),
  measure: async () => (await import("../tools/measure/screen")).createMeasureScreen(),
};
export type Id = keyof typeof tools;
export function isTool(id: unknown): id is Id {
  return typeof id === "string" && Object.hasOwn(tools, id);
}
export const registry = {
  ...tools,
  "compress-series": async () => (await import("../tools/compress/screen")).createCompression(true),
  tools: async () => (await import("./workshop")).createWorkshop(),
};
export type Route = keyof typeof registry;
export function isRoute(id: string): id is Route {
  return id === "tools" || id === "compress-series" || isTool(id);
}
