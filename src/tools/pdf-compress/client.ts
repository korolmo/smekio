import { checkSize } from "../document-pdf/limits";
import { encode } from "../photo-pdf/photo";
import { run } from "../../app/jobs";
import type { CompressionResult, DocumentInfo, Progress } from "./operations";
import type { Input, Job, Reply } from "./protocol";

async function encodeImage(bytes: Uint8Array, width: number, height: number, quality: number, signal: AbortSignal) {
  const image = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "image/jpeg" }), { imageOrientation: "none" });
  const canvas = document.createElement("canvas");
  try {
    try {
      signal.throwIfAborted();
      if (image.width !== width || image.height !== height) return;
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return;
      ctx.drawImage(image, 0, 0);
    } finally { image.close(); }
    const blob = await encode(canvas, quality);
    signal.throwIfAborted();
    return new Uint8Array(await blob.arrayBuffer());
  } finally { canvas.width = canvas.height = 0; }
}

export function execute(request: Job & { kind: "inspect" }, signal: AbortSignal): Promise<DocumentInfo>;
export function execute(request: Job & { kind: "compress" }, signal: AbortSignal, progress: (value: Progress) => void): Promise<CompressionResult>;
export function execute(request: Job, signal: AbortSignal, progress?: (value: Progress) => void): Promise<DocumentInfo | CompressionResult> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted(); checkSize([request.file]);
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    let done = false;
    const cleanup = () => { if (done) return; done = true; clearTimeout(timer); signal.removeEventListener("abort", cancel); worker.terminate(); };
    const fail = (error: unknown) => { if (!done) { cleanup(); reject(error); } };
    const cancel = () => fail(signal.reason);
    const timer = setTimeout(() => fail(Error("Обработка PDF заняла слишком много времени. Попробуйте меньший документ.")), request.kind === "inspect" ? 60000 : 120000);
    signal.addEventListener("abort", cancel, { once: true });
    worker.onmessage = async ({ data }: MessageEvent<Reply>) => {
      if (done) return;
      if (data.kind === "encode") {
        let bytes: Uint8Array | undefined;
        try { bytes = await run(() => encodeImage(data.bytes, data.width, data.height, data.quality, signal), signal); }
        catch { /* A JPEG that cannot be safely decoded remains unchanged. */ }
        if (!done && !signal.aborted) {
          try { worker.postMessage({ kind: "encoded", bytes } satisfies Input, bytes ? [bytes.buffer as ArrayBuffer] : []); }
          catch (error) { fail(error); }
        }
      } else if (data.kind === "progress") progress?.(data.progress);
      else if (data.kind === "error") fail(Error(data.message));
      else { cleanup(); resolve(data.kind === "info" ? data.info : data.result); }
    };
    worker.onerror = event => { event.preventDefault(); fail(Error("Не удалось обработать PDF. Выберите другой или меньший документ.")); };
    worker.onmessageerror = () => fail(Error("Не удалось получить результат обработки PDF."));
    try { worker.postMessage(request); } catch (error) { fail(error); }
  });
}
