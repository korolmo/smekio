import { checkSize } from "./limits";
import type { EditedPage } from "./operations";
import type { SearchPage } from "../ocr/searchable";

export type Request =
  | { kind: "searchable"; files: Blob[]; pages: SearchPage[] }
  | { kind: "inspect"; files: Blob[] }
  | { kind: "merge"; files: Blob[] }
  | { kind: "extract"; files: Blob[]; pages: number[] }
  | { kind: "edit"; files: Blob[]; pages: EditedPage[] }
  | { kind: "archive"; files: Blob[]; groups: number[][]; names: string[] };
export type Reply = { value: number | Uint8Array | Blob } | { error: string };

export function execute(request: Request & { kind: "inspect" }, signal: AbortSignal): Promise<number>;
export function execute(request: Request & { kind: "merge" | "extract" | "edit" | "searchable" }, signal: AbortSignal): Promise<Uint8Array>;
export function execute(request: Request & { kind: "archive" }, signal: AbortSignal): Promise<Blob>;
export function execute(request: Request, signal: AbortSignal): Promise<number | Uint8Array | Blob> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    checkSize(request.files);
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      worker.terminate();
    };
    function fail(error: unknown) {
      cleanup();
      reject(error);
    }
    function cancel() {
      fail(signal.reason);
    }
    const timer = setTimeout(() => fail(Error("Обработка PDF заняла слишком много времени. Попробуйте меньший документ.")), 60_000);
    signal.addEventListener("abort", cancel, { once: true });
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      cleanup();
      if ("error" in data) reject(Error(data.error));
      else resolve(data.value);
    };
    worker.onerror = () => fail(Error("Не удалось обработать PDF. Попробуйте меньший или другой документ."));
    worker.onmessageerror = () => fail(Error("Не удалось получить готовый PDF."));
    try {
      worker.postMessage(request);
    } catch (error) {
      fail(error);
    }
  });
}
