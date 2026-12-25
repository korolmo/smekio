import { draw } from "../../media/raster";
import { side } from "./model";

type Reply = { progress: string } | { error: string } | { pixels: Uint8ClampedArray<ArrayBuffer> };

// A series processes one image at a time and keeps the model in a single worker.
export function createSegmenter() {
  let worker: Worker | undefined;
  function dispose() { worker?.terminate(); worker = undefined; }
  function segment(image: HTMLCanvasElement, signal: AbortSignal, notify: (message: string) => void) {
    return new Promise<HTMLCanvasElement>((resolve, reject) => {
      signal.throwIfAborted();
      const mask = draw(image, side, side);
      const ctx = mask.getContext("2d")!;
      const rgba = ctx.getImageData(0, 0, side, side).data;
      const active = worker ??= new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      const abort = () => fail(signal.reason);
      const timeout = setTimeout(() => fail(Error("Обработка заняла слишком много времени. Повторите попытку.")), 90000);
      function finish() {
        clearTimeout(timeout);
        signal.removeEventListener("abort", abort);
        active.onerror = active.onmessageerror = active.onmessage = null;
      }
      function fail(error: unknown) { finish(); dispose(); reject(error); }
      active.onerror = active.onmessageerror = () => fail(Error("Не удалось запустить модель. Повторите попытку."));
      active.onmessage = ({ data }: MessageEvent<Reply>) => {
        if ("progress" in data) return notify(data.progress);
        if ("error" in data) return fail(Error(data.error));
        finish();
        try {
          ctx.putImageData(new ImageData(data.pixels, side, side), 0, 0);
          resolve(mask);
        } catch (error) { dispose(); reject(error); }
      };
      signal.addEventListener("abort", abort, { once: true });
      try { active.postMessage(rgba, [rgba.buffer]); } catch (error) { fail(error); }
    });
  }
  return { segment, dispose };
}

export async function segment(image: HTMLCanvasElement, signal: AbortSignal, notify: (message: string) => void) {
  const processor = createSegmenter();
  try { return await processor.segment(image, signal, notify); }
  finally { processor.dispose(); }
}

// Keep the original alpha, including any transparent holes inside the subject.
export function applyMask(canvas: HTMLCanvasElement, mask: HTMLCanvasElement, white: boolean) {
  const ctx = canvas.getContext("2d")!;
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(mask, 0, 0, canvas.width, canvas.height);
  if (white) {
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.restore();
}
