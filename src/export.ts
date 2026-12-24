import type { PhotoDoc } from './document';
import { drawScene } from './draw';

export type ExportMime = 'image/jpeg' | 'image/png';

function encode(canvas: HTMLCanvasElement, mime: ExportMime): Promise<Blob | null> {
  return new Promise((resolve, reject) => {
    // Chromium can defer the asynchronous encoder. Restrict the synchronous
    // fallback to canvases with at most 1 MB of uncompressed RGBA pixels.
    const timer = canvas.width * canvas.height <= 250_000 ? window.setTimeout(() => {
      try {
        const [header, data] = canvas.toDataURL(mime, 0.92).split(',');
        const type = /^data:([^;]+);base64$/.exec(header)?.[1];
        resolve(type && data ? new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], {type}) : null);
      } catch (error) {
        reject(error);
      }
    }, 1000) : undefined;
    try {
      canvas.toBlob(blob => {
        window.clearTimeout(timer);
        resolve(blob);
      }, mime, 0.92);
    } catch (error) {
      window.clearTimeout(timer);
      reject(error);
    }
  });
}

export async function prepare(photo: ImageBitmap, doc: PhotoDoc, mime: ExportMime): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = doc.W;
  canvas.height = doc.H;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Не удалось создать изображение');
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, doc.W, doc.H);
    }
    drawScene(ctx, photo, doc);
    const blob = await encode(canvas, mime);
    if (!blob?.size || blob.type !== mime) throw new Error('Не удалось создать файл выбранного формата');
    const signature = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
    const valid = mime === 'image/png'
      ? [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => signature[i] === byte)
      : signature[0] === 255 && signature[1] === 216 && signature[2] === 255;
    if (!valid) throw new Error('Не удалось проверить формат файла');
    return new File([blob], mime === 'image/png' ? 'smekio.png' : 'smekio.jpg', {type: mime});
  } finally {
    canvas.width = canvas.height = 0;
  }
}
