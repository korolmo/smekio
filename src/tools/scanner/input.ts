import { capture } from "../../camera";
import { inspectImage } from "../../media/inspect";
import { draw, encode, render } from "../../media/raster";
import { MAX_BYTES, targetSize } from "../../photo";
import { detect, frame, type Quad } from "./geometry";

export function release(canvas: HTMLCanvasElement) {
  canvas.width = canvas.height = 0;
}

export async function shoot(signal: AbortSignal, root: HTMLElement) {
  const bitmap = await capture(signal, root, { width: 2560, height: 1440 });
  try {
    signal.throwIfAborted();
    const canvas = draw(bitmap, bitmap.width, bitmap.height);
    try {
      return new File([await encode(canvas, "image/png", undefined, signal)], "Камера.png", { type: "image/png" });
    } finally {
      release(canvas);
    }
  } finally {
    bitmap.close();
  }
}

export async function openFrame(file: File, signal: AbortSignal) {
  if (file.size > MAX_BYTES) throw Error("Выберите снимок до 20 МиБ.");
  const { w, h, kind } = await inspectImage(file);
  signal.throwIfAborted();
  const [width, height] = targetSize(w, h);
  if (width < 2 || height < 2) throw Error("Кадр слишком узкий. Выберите другой снимок.");
  const { canvas } = await render(file, () => !signal.aborted, { w: width, h: height });
  try {
    const ctx = canvas.getContext("2d")!;
    let alpha = false;
    if (kind !== "jpeg") {
      for (let y = 0; y < height && !alpha; y += 64) {
        const { data } = ctx.getImageData(0, y, width, Math.min(height - y, 64));
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] !== 255) {
            alpha = true;
            break;
          }
        }
      }
      if (alpha) {
        ctx.globalCompositeOperation = "destination-over";
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, width, height);
      }
    }
    const scale = Math.min(1, 480 / Math.max(width, height));
    const sw = Math.max(2, Math.round(width * scale)), sh = Math.max(2, Math.round(height * scale));
    const small = draw(canvas, sw, sh);
    try {
      const corners = detect(small.getContext("2d")!.getImageData(0, 0, sw, sh));
      const points: Quad = frame(width, height);
      corners?.forEach(({ x, y }, i) => {
        points[i] = { x: Math.round(x * (width - 1) / (sw - 1)), y: Math.round(y * (height - 1) / (sh - 1)) };
      });
      return { file, canvas, points, alpha, found: !!corners };
    } finally {
      release(small);
    }
  } catch (error) {
    release(canvas);
    throw error;
  }
}
