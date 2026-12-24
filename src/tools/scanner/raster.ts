import { targetSize } from "../../photo";
import { valid, type Point, type Quad } from "./geometry";

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Обратная проекция единичного квадрата на четыре угла в исходном кадре.
// Центр результата приходится на пересечение диагоналей листа.
export async function rectify(image: ImageData, q: Quad, signal: AbortSignal) {
  signal.throwIfAborted();
  const { width: w, height: h, data: source } = image;
  if (!valid(q, w, h)) throw Error("Проверьте четыре угла листа.");
  const [a, b, c, d] = q;
  const [width, height] = targetSize(
    1 + Math.round(Math.max(distance(a, b), distance(d, c))),
    1 + Math.round(Math.max(distance(a, d), distance(b, c))),
  );
  if (width < 2 || height < 2) throw Error("Область слишком узкая. Раздвиньте углы листа.");
  const data = new Uint8ClampedArray(width * height * 4);
  const dx = a.x - b.x + c.x - d.x, dy = a.y - b.y + c.y - d.y;
  const det = (b.x - c.x) * (d.y - c.y) - (d.x - c.x) * (b.y - c.y);
  const g = (dx * (d.y - c.y) - dy * (d.x - c.x)) / det;
  const k = (dy * (b.x - c.x) - dx * (b.y - c.y)) / det;
  let start = performance.now();
  for (let y = 0; y < height; y++) {
    if (performance.now() - start > 20) {
      await new Promise(resolve => setTimeout(resolve, 0));
      signal.throwIfAborted();
      start = performance.now();
    }
    const v = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const z = 1 + g * u + k * v;
      const bx = (1 + g) * u, by = (1 + k) * v;
      const sx = Math.min(w - 1, Math.max(0, (a.x * (1-u-v) + b.x * bx + d.x * by) / z));
      const sy = Math.min(h - 1, Math.max(0, (a.y * (1-u-v) + b.y * bx + d.y * by) / z));
      const ix = Math.floor(sx), iy = Math.floor(sy);
      const fx = sx - ix, fy = sy - iy;
      const p = (iy * w + ix) * 4, r = ix < w - 1 ? 4 : 0, down = iy < h - 1 ? w * 4 : 0;
      const dest = (y * width + x) * 4;
      for (let j = 0; j < 3; j++) {
        const i = p + j;
        const top = source[i] * (1 - fx) + source[i + r] * fx;
        const bottom = source[i + down] * (1 - fx) + source[i + down + r] * fx;
        data[dest + j] = top * (1 - fy) + bottom * fy;
      }
      data[dest + 3] = 255;
    }
  }
  return { data, width, height };
}

// Мягкая S-кривая для бумаги и текста. Плавно сводим поправку к нулю для цветных чернил.
export function enhance(data: Uint8ClampedArray) {
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    if (spread >= 48) continue;
    const t = (r + 2 * g + b) / 1020;
    const delta = 255 * t * (1 - t) * (2 * t - 1) * (1 - spread / 48);
    data[i] += delta;
    data[i + 1] += delta;
    data[i + 2] += delta;
  }
}
