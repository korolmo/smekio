import { inspectImage } from "../../media/inspect";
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
};
export type Result = { blob: Blob; w: number; h: number; original?: boolean };
// The preview always compares the exact downloadable Blob with the requested byte limit.
export const Codec = (() => {
  const fits = (blob: Blob, limit: number) => blob.size <= limit;
  const encode = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
    new Promise<Blob>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("Сохранение заняло слишком много времени. Повторите попытку.")),
        30000,
      );
      canvas.toBlob(
        (blob) => {
          clearTimeout(timer);
          if (blob?.size && blob.type === type) resolve(blob);
          else reject(Error("Браузер не смог сохранить этот формат. Попробуйте другой."));
        },
        type,
        quality,
      );
    });
  async function read(file: File, valid: () => boolean) {
    const { w, h, kind } = await inspectImage(file);
    if (!valid()) throw Error("Отменено");
    // В серии декодируем без <img> и URL. Пиксели декодера нужны только до drawImage.
    const image = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
      throw Error("Фото не открылось. Проверьте файл или выберите другое.");
    });
    let canvas: HTMLCanvasElement;
    try {
      if (!valid()) throw Error("Отменено");
      if (image.width !== w || image.height !== h)
        throw Error("Не удалось проверить ориентацию");
      canvas = draw(image, w, h);
    } finally {
      image.close();
    }
    try {
      let alpha = false;
      if (kind !== "jpeg") {
        const ctx = canvas.getContext("2d")!;
        for (let y = 0; y < h && !alpha; y += 128) {
          const pixels = ctx.getImageData(0, y, w, Math.min(128, h - y)).data;
          for (let j = 3; j < pixels.length; j += 4)
            if (pixels[j] !== 255) {
              alpha = true;
              break;
            }
        }
      }
      return { canvas, kind, w, h, file, alpha };
    } catch (e) {
      canvas.width = canvas.height = 0;
      throw e;
    }
  }
  function draw(img: CanvasImageSource, w: number, h: number, color?: string | null) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    try {
      const ctx = c.getContext("2d");
      if (!ctx) throw Error("Недостаточно памяти. Выберите фото меньшего размера.");
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, w, h);
      return c;
    } catch (e) {
      c.width = c.height = 0;
      throw e;
    }
  }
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
    const { kind, limit, mode, quality, color, lossy, scale, low } = opt;
    const same = src.kind === kind,
      original = { blob: src.file, w: src.w, h: src.h, original: true };
    if (same && mode === "limit" && fits(src.file, limit)) return original;
    const w = Math.max(1, Math.round(src.w * scale)),
      h = Math.max(1, Math.round(src.h * scale));
    const flatten = kind === "jpeg" && src.alpha;
    const canvas =
      flatten || scale !== 1 || lossy ? draw(src.canvas, w, h, flatten ? color : null) : src.canvas;
    const attempt = async (q?: number) => {
      if (!valid()) throw Error("Отменено");
      const blob = await encode(canvas, "image/" + kind, q);
      return { blob, w, h };
    };
    try {
      if (kind === "png") {
        if (lossy) reduceColors(canvas);
        const png = await attempt();
        return same && scale === 1 && src.file.size <= png.blob.size ? original : png;
      }
      if (mode !== "limit") {
        const encoded = await attempt(mode === "auto" ? 0.82 : quality);
        return same && mode === "auto" && src.file.size <= encoded.blob.size ? original : encoded;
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
