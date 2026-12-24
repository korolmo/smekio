import type { Receiver } from "./transfer";
export interface Screen {
  activate(host: HTMLElement): void;
  suspend(): void;
  dispose(): void;
  receive?: Receiver;
  legacyOpen?(blob: Blob, name: string, signal: AbortSignal): Promise<void>;
}
export const registry = {
  scanner: async () => (await import("../tools/scanner/screen")).createScanner(),
  hide: async () => (await import("../tools/hide/screen")).createHide(),
  resize: async () => (await import("../tools/resize/screen")).createResize(),
  "photo-pdf": async () => (await import("../tools/photo-pdf/screen")).createPdf(),
  compress: async () => (await import("../tools/compress/screen")).createCompression(),
  measure: async () => (await import("../tools/measure/screen")).createMeasureScreen(),
  tools: async () => (await import("./workshop")).createWorkshop(),
};
export type Route = keyof typeof registry;
