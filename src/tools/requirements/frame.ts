export type Size = { w: number; h: number };
export type FrameMode = "crop" | "manual" | "fields" | "blur";
export type Frame = { mode: FrameMode; x: number; y: number; zoom: number };
export const initialFrame = (): Frame => ({ mode: "crop", x: 0.5, y: 0.5, zoom: 1 });
export const clamp = (value: number) => Math.min(1, Math.max(0, value));

// The rectangle is in oriented source pixels, including fractional coordinates.
export function cropRect(source: Size, target: Size, frame: Frame) {
  const scale = Math.max(target.w / source.w, target.h / source.h) * frame.zoom;
  const w = target.w / scale, h = target.h / scale;
  const x = (source.w - w) * frame.x, y = (source.h - h) * frame.y;
  return { x, y, w, h };
}

function drawCrop(ctx: CanvasRenderingContext2D, image: CanvasImageSource, source: Size, target: Size, frame: Frame) {
  const { x, y, w, h } = cropRect(source, target, frame);
  ctx.drawImage(image, x, y, w, h, 0, 0, ctx.canvas.width, ctx.canvas.height);
}

// Blur a very small cover image with a box filter, then interpolate it to the output size.
// This also works in engines without CanvasRenderingContext2D.filter.
function background(ctx: CanvasRenderingContext2D, image: CanvasImageSource, source: Size, target: Size) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(48 * target.w / Math.max(target.w, target.h)));
  canvas.height = Math.max(1, Math.round(48 * target.h / Math.max(target.w, target.h)));
  const small = canvas.getContext("2d")!;
  try {
    small.fillStyle = "white";
    small.fillRect(0, 0, canvas.width, canvas.height);
    small.imageSmoothingQuality = "high";
    drawCrop(small, image, source, target, initialFrame());
    const pixels = small.getImageData(0, 0, canvas.width, canvas.height);
    const input = new Uint8ClampedArray(pixels.data);
    const radius = 3;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const sums = [0, 0, 0];
        let count = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const ix = Math.min(canvas.width - 1, Math.max(0, x + dx));
            const iy = Math.min(canvas.height - 1, Math.max(0, y + dy));
            const index = (iy * canvas.width + ix) * 4;
            for (let channel = 0; channel < 3; channel++) sums[channel] += input[index + channel];
            count++;
          }
        }
        const index = (y * canvas.width + x) * 4;
        for (let channel = 0; channel < 3; channel++) pixels.data[index + channel] = sums[channel] / count;
      }
    }
    small.putImageData(pixels, 0, 0);
    ctx.drawImage(canvas, 0, 0, ctx.canvas.width, ctx.canvas.height);
  } finally { canvas.width = canvas.height = 0; }
}

export function drawFrame(canvas: HTMLCanvasElement, image: CanvasImageSource, source: Size, target: Size, frame: Frame, opaque: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Недостаточно памяти для кадра.");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  if (opaque || frame.mode === "fields" || frame.mode === "blur") {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (frame.mode === "crop" || frame.mode === "manual") {
    drawCrop(ctx, image, source, target, frame.mode === "crop" ? initialFrame() : frame);
    return;
  }
  if (frame.mode === "blur") background(ctx, image, source, target);
  const scale = Math.min(target.w / source.w, target.h / source.h);
  const w = source.w * scale / target.w * canvas.width;
  const h = source.h * scale / target.h * canvas.height;
  ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
}
