import { checkPages, checkSize } from "../document-pdf/limits";
import { inspectImage } from "../../media/inspect";
import { encode, render } from "../../media/raster";
import { selectPages, textFromItems } from "./text";
import type { SearchPage } from "./searchable";
import type { Language } from "./engine";

export type Source = { file: File; pages?: number };
export async function inspectSource(file: File, signal: AbortSignal): Promise<Source> {
  if (file.size > 32 * 1024 * 1024) throw Error("Один файл не должен превышать 32 МиБ.");
  checkSize([file]);
  const header = new TextDecoder().decode(await file.slice(0, 1024).arrayBuffer());
  if (!header.includes("%PDF-")) {
    await inspectImage(file);
    signal.throwIfAborted();
    return { file };
  }
  const { openThumbnails } = await import("../document-pdf/thumbnails");
  const document = await openThumbnails(file, signal);
  try { checkPages(document.pages); return { file, pages: document.pages }; }
  finally { document.close(); }
}
export async function recognizeSource(source: Source, selection: string, force: boolean, language: Language,
  signal: AbortSignal, progress: (message: string) => void) {
  let engine: Awaited<ReturnType<typeof import("./engine").openEngine>> | undefined;
  let pageProgress = "";
  const report = (message: string) => progress(pageProgress ? `${pageProgress}. ${message}` : message);
  async function recognize(canvas: HTMLCanvasElement) {
    try {
      signal.throwIfAborted();
      if (!engine) {
        report("Готовим локальный распознаватель…");
        const { openEngine } = await import("./engine");
        engine = await openEngine(language, signal, report);
      }
      return await engine.recognize(await encode(canvas, "image/png", undefined, signal), !!source.pages);
    } finally { canvas.width = canvas.height = 0; }
  }
  try {
    if (!source.pages) {
      const { canvas } = await render(source.file, () => !signal.aborted, (w, h) => ({ w, h, color: "white" }));
      const { text, pdf } = await recognize(canvas);
      if (text.length > 2_000_000) throw Error("Результат больше 2 млн символов.");
      return { text, empty: [] as number[], photo: pdf, pages: [], preserved: 0 };
    }
    const pages = selectPages(selection, source.pages);
    const { openThumbnails } = await import("../document-pdf/thumbnails");
    const document = await openThumbnails(source.file, signal);
    const texts: string[] = [], empty: number[] = [], selected: SearchPage[] = [];
    let preserved = 0;
    try {
      let total = 0;
      for (const [index, page] of pages.entries()) {
        signal.throwIfAborted();
        pageProgress = `Страница ${page} (${index + 1} из ${pages.length})`;
        progress(pageProgress);
        const entry: SearchPage = { number: page };
        selected.push(entry);
        const existing = textFromItems(await document.text(page));
        let text = existing;
        if (force || !existing) {
          const canvas = window.document.createElement("canvas");
          try {
            const placement = await document.render(page, 0, canvas, signal, 3000, true);
            const result = await recognize(canvas);
            text = result.text;
            if (existing) preserved++;
            else if (text) entry.layer = { ...placement, pdf: result.pdf };
          } finally { canvas.width = canvas.height = 0; }
        }
        if (!text) empty.push(page);
        texts.push(text);
        total += text.length;
        if (total > 2_000_000) throw Error("Результат больше 2 млн символов. Выберите меньше страниц.");
      }
    } finally { document.close(); }
    return { text: texts.join("\n\n"), empty, pages: selected, preserved };
  } finally { engine?.close(); }
}
