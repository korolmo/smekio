import { read, draw, encode } from "../../media/raster";
import { drawFrame, initialFrame, type Frame } from "../requirements/frame";
export type Source = Awaited<ReturnType<typeof Codec.read>>;
export type Options = {
  kind: string;
  limit: number;
  mode: string;
  quality: number;
  color: string;
  scale: number;
  low: boolean;
  lossy: boolean;
  dimensions?: { w: number; h: number; frame?: Frame };
};
export type Result = { blob: Blob; w: number; h: number; original?: boolean };
// The preview always compares the exact downloadable Blob with the requested byte limit.
export const Codec = (() => {
  const fits = (blob: Blob, limit: number) => blob.size <= limit;
  function reduceColors(c: HTMLCanvasElement) {
    const ctx = c.getContext("2d")!,
      im = ctx.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < im.data.length; i += 4) {
      for (let k = i; k < i + 3; k++) im.data[k] = Math.round(im.data[k] / 17) * 17;
    }
    ctx.putImageData(im, 0, 0);
  }
  async function compress(
    src: {
      kind: string;
      file: File;
      w: number;
      h: number;
      alpha: boolean;
      canvas: HTMLCanvasElement;
    },
    opt: Options,
    valid: () => boolean,
  ): Promise<Result> {
    const { kind, limit, mode, quality, color, lossy, scale, low, dimensions } = opt;
    const same = src.kind === kind,
      original = { blob: src.file, w: src.w, h: src.h, original: true };
    const w = Math.max(1, Math.round((dimensions?.w ?? src.w) * scale)),
      h = Math.max(1, Math.round((dimensions?.h ?? src.h) * scale));
    const reframed = !!dimensions && (w !== src.w || h !== src.h ||
      !!dimensions.frame && dimensions.frame.mode !== "crop");
    const unchanged = same && !reframed && scale === 1;
    if (unchanged && mode === "limit" && fits(src.file, limit)) return original;
    const flatten = kind === "jpeg" && src.alpha;
    let canvas = src.canvas;
    if (reframed && dimensions?.frame) {
      canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      try {
        drawFrame(canvas, src.canvas, src, { w, h }, dimensions.frame ?? initialFrame(), false);
        if (flatten) {
          const frame = canvas;
          canvas = draw(frame, w, h, color);
          frame.width = frame.height = 0;
        }
      } catch (error) { canvas.width = canvas.height = 0; throw error; }
    } else if (flatten || scale !== 1 || reframed || lossy) {
      canvas = draw(src.canvas, w, h, flatten ? color : null);
    }
    const attempt = async (q?: number) => {
      if (!valid()) throw Error("Отменено");
      const blob = await encode(canvas, "image/" + kind, q);
      return { blob, w, h };
    };
    try {
      if (kind === "png") {
        if (lossy) reduceColors(canvas);
        const png = await attempt();
        return unchanged && src.file.size <= png.blob.size ? original : png;
      }
      if (mode !== "limit") {
        const encoded = await attempt(mode === "auto" ? 0.82 : quality);
        return unchanged && mode === "auto" && src.file.size <= encoded.blob.size ? original : encoded;
      }
      let left = low ? 5 : 72,
        right = 97;
      let best = await attempt(left / 100);
      if (!fits(best.blob, limit)) return best;
      while (left < right) {
        const q = Math.ceil((left + right) / 2),
          next = await attempt(q / 100);
        if (fits(next.blob, limit)) {
          best = next;
          left = q;
        } else right = q - 1;
      }
      return best;
    } finally {
      if (canvas !== src.canvas) canvas.width = canvas.height = 0;
    }
  }
  return { read, encode, compress, fits };
})();
