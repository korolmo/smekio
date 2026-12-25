import { AnnotationMode, getDocument, PDFWorker } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

const fontUrls = import.meta.glob<string>("../../../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}", { eager: true, import: "default", query: "?url" });
const mapUrls = import.meta.glob<string>("../../../node_modules/pdfjs-dist/cmaps/*.bcmap", { eager: true, import: "default", query: "?url" });
function assets(urls: Record<string, string>) {
  return new Map(Object.entries(urls).map(([path, url]) => [path.split("/").at(-1)!, url]));
}
const fonts = assets(fontUrls), cmaps = assets(mapUrls);
async function readAsset(files: Map<string, string>, name: string) {
  const url = files.get(name);
  if (!url) throw Error("Ресурс просмотра недоступен.");
  const response = await fetch(url);
  if (!response.ok) throw Error("Ресурс просмотра недоступен.");
  return new Uint8Array(await response.arrayBuffer());
}
class FontData {
  fetch({ filename }: { filename: string }) { return readAsset(fonts, filename); }
}
class CMapData {
  async fetch({ name }: { name: string }) {
    return { cMapData: await readAsset(cmaps, name + ".bcmap"), isCompressed: true };
  }
}

export async function openThumbnails(file: Blob, signal: AbortSignal) {
  const data = await file.arrayBuffer();
  signal.throwIfAborted();
  const port = new Worker(workerUrl, { type: "module" });
  const worker = PDFWorker.create({ port });
  const loading = getDocument({ data, worker, isEvalSupported: false, enableXfa: false,
    useWorkerFetch: false, useWasm: false, stopAtErrors: true, maxImageSize: 16_000_000,
    canvasMaxAreaInBytes: 16 * 1024 * 1024,
    StandardFontDataFactory: FontData, CMapReaderFactory: CMapData });
  let closed = false, rejectSession!: (reason: unknown) => void;
  const failure = new Promise<never>((_, reject) => { rejectSession = reject; });
  function close(reason: unknown) {
    if (closed) return;
    closed = true;
    rejectSession(reason);
    signal.removeEventListener("abort", cancel);
    const terminate = () => { worker.destroy(); port.terminate(); };
    const deadline = setTimeout(terminate, 1000);
    void loading.destroy().catch(() => {}).finally(() => { clearTimeout(deadline); terminate(); });
  }
  const cancel = () => close(signal.reason);
  port.onerror = event => { event.preventDefault(); close(Error("Не удалось запустить просмотр PDF.")); };
  signal.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(() => close(Error("Просмотр PDF занял слишком много времени.")), 30000);
  try {
    const pdf = await Promise.race([loading.promise, failure]);
    signal.throwIfAborted();
    return {
      pages: pdf.numPages,
      close: () => close(new DOMException("Closed", "AbortError")),
      async text(number: number) {
        const timer = setTimeout(() => close(Error("Извлечение текста заняло слишком много времени.")), 30000);
        try {
          const page = await Promise.race([pdf.getPage(number), failure]);
          try { return (await Promise.race([page.getTextContent(), failure])).items; }
          finally { page.cleanup(); }
        } finally { clearTimeout(timer); }
      },
      async render(number: number, turns: number, canvas: HTMLCanvasElement, renderSignal: AbortSignal, longSide = 200, forOcr = false) {
        const timer = setTimeout(() => close(Error("Просмотр страницы занял слишком много времени.")), 20000);
        try {
          const page = await Promise.race([pdf.getPage(number), failure]);
          try {
            const rotation = (page.rotate + turns * 90) % 360;
            const source = page.getViewport({ scale: 1, rotation });
            const longest = Math.max(source.width, source.height);
            const target = forOcr ? Math.min(longSide, Math.max(1600, longest * 3)) : Math.min(2000, longSide);
            const viewport = page.getViewport({ scale: target / longest, rotation });
            renderSignal.throwIfAborted();
            canvas.width = Math.max(1, Math.ceil(viewport.width));
            canvas.height = Math.max(1, Math.ceil(viewport.height));
            const task = page.render({ canvas, viewport, annotationMode: AnnotationMode.ENABLE, background: "white" });
            const cancelRender = () => task.cancel();
            renderSignal.addEventListener("abort", cancelRender, { once: true });
            try { await Promise.race([task.promise, failure]); }
            finally { renderSignal.removeEventListener("abort", cancelRender); }
            // Map the upright OCR canvas back into the original, possibly rotated CropBox.
            const [x, y] = viewport.convertToPdfPoint(0, canvas.height);
            const pixelsPerUnit = viewport.scale * page.userUnit;
            return { x, y, width: canvas.width / pixelsPerUnit, height: canvas.height / pixelsPerUnit, rotation };
          } finally { page.cleanup(); }
        }
        finally {
          clearTimeout(timer);
        }
      },
    };
  } catch (error) {
    close(error);
    throw error;
  } finally { clearTimeout(timeout); }
}
