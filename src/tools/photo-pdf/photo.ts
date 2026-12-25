import { inspectImage } from "../../media/inspect";
function hasTransparency(image: ImageBitmap) {
  const strip = document.createElement("canvas");
  strip.width = image.width;
  strip.height = 64;
  try {
    const ctx = strip.getContext("2d", { willReadFrequently: true })!;
    for (let y = 0; y < image.height; y += 64) {
      const h = Math.min(64, image.height - y);
      ctx.clearRect(0, 0, image.width, h);
      ctx.drawImage(image, 0, y, image.width, h, 0, 0, image.width, h);
      const pixels = ctx.getImageData(0, 0, image.width, h).data;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) return true;
    }
    return false;
  } finally {
    strip.width = strip.height = 0;
  }
}

export async function photo(file: File, valid: () => boolean, turns = 0, thumbnail = false, draw = true) {
  if (!valid()) throw Error("Отменено");
  if (file.size > 20 * 1024 * 1024) throw Error("Файл больше 20 МиБ. Выберите уменьшенную копию.");
  const { w, h, kind } = await inspectImage(file);
  if (!valid()) throw Error("Отменено");
  const scale = Math.min(1, 2560 / Math.max(w, h), Math.sqrt(4e6 / (w * h)));
  const width = Math.max(1, Math.floor(w * scale)),
    height = Math.max(1, Math.floor(h * scale));
  const image = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw Error("Не удалось открыть фото. Проверьте файл.");
  });
  try {
    if (!valid()) throw Error("Отменено");
    if (image.width !== w || image.height !== h)
      throw Error("Не удалось проверить ориентацию снимка.");
    const alpha = thumbnail && kind !== "jpeg" && hasTransparency(image);
    const factor = thumbnail ? Math.min(1, 180 / Math.max(width, height)) : 1;
    const a = Math.max(1, Math.round(width * factor)),
      b = Math.max(1, Math.round(height * factor));
    const canvas = document.createElement("canvas");
    if (!draw) {
      canvas.width = canvas.height = 0;
      return { canvas, alpha, width, height };
    }
    canvas.width = turns % 2 ? b : a;
    canvas.height = turns % 2 ? a : b;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Недостаточно памяти. Выберите фото меньшего размера.");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((turns * Math.PI) / 2);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, -a / 2, -b / 2, a, b);
    return { canvas, alpha, width, height };
  } finally {
    image.close();
  }
}

export async function encode(canvas: HTMLCanvasElement, quality = 0.92) {
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(Error("Сохранение заняло слишком много времени. Повторите попытку.")),
      30000,
    );
    canvas.toBlob(
      (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      "image/jpeg",
      quality,
    );
  });
  if (
    !blob ||
    blob.type !== "image/jpeg" ||
    blob.size < 4 ||
    new DataView(await blob.slice(0, 2).arrayBuffer()).getUint16(0) !== 0xffd8
  )
    throw Error("Браузер не смог сохранить страницу. Повторите попытку.");
  return blob;
}
