// Chromium can defer toBlob under load. Keep synchronous work below 1 MB of RGBA.
export function encodeCanvas(
  canvas: HTMLCanvasElement,
  mime: string,
  quality?: number,
  signal?: AbortSignal,
): Promise<Blob | null> {
  return new Promise((resolve, reject) => {
    const small = canvas.width * canvas.height <= 250_000;
    const timer = window.setTimeout(() => {
      try {
        signal?.throwIfAborted();
        if (!small) throw Error("Сохранение заняло слишком много времени. Повторите попытку.");
        const [header, data] = canvas.toDataURL(mime, quality).split(",");
        const type = /^data:([^;]+);base64$/.exec(header)?.[1];
        resolve(type && data ? new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type }) : null);
      } catch (error) {
        reject(error);
      }
    }, small ? 1000 : 30000);
    try {
      canvas.toBlob(blob => {
        window.clearTimeout(timer);
        resolve(blob);
      }, mime, quality);
    } catch (error) {
      window.clearTimeout(timer);
      reject(error);
    }
  });
}
