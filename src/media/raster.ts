import { inspectImage } from "./inspect";

export const encode = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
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
export async function render(file: File, valid: () => boolean, target?: { w: number; h: number; color?: string }) {
  const { w, h, kind } = await inspectImage(file);
  if (!valid()) throw Error("Отменено");
  // В серии декодируем без <img> и URL. Пиксели декодера нужны только до drawImage.
  const image = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw Error("Фото не открылось. Проверьте файл или выберите другое.");
  });
  try {
    if (!valid()) throw Error("Отменено");
    if (image.width !== w || image.height !== h)
      throw Error("Не удалось проверить ориентацию");
    const canvas = draw(image, target?.w ?? w, target?.h ?? h, target?.color);
    return { canvas, w, h, kind };
  } finally {
    image.close();
  }
}

export async function read(file: File, valid: () => boolean) {
  const { canvas, w, h, kind } = await render(file, valid);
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
export function draw(img: CanvasImageSource, w: number, h: number, color?: string | null) {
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
