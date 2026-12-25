import workerUrl from "tesseract.js/dist/worker.min.js?url";
import coreUrl from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import engUrl from "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url";
import rusUrl from "@tesseract.js-data/rus/4.0.0_best_int/rus.traineddata.gz?url";

const urls = { eng: engUrl, rus: rusUrl };
export type Language = "eng" | "rus" | "rus+eng";

// Own the worker from construction so even initial model loading can be stopped.
export async function openEngine(language: Language, signal: AbortSignal, progress: (value: string) => void) {
  signal.throwIfAborted();
  const worker = new Worker(workerUrl);
  let serial = 0;
  const close = () => worker.terminate();
  signal.addEventListener("abort", close, { once: true });
  function call<T>(action: string, payload: object, transfer: Transferable[] = []) {
    return new Promise<T>((resolve, reject) => {
      const jobId = String(++serial);
      function finish(error?: unknown, data?: T) {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
        if (error) reject(error); else resolve(data as T);
      }
      const abort = () => finish(signal.reason);
      const timer = setTimeout(() => finish(Error("Распознавание заняло слишком много времени. Повторите попытку.")), 120000);
      signal.addEventListener("abort", abort, { once: true });
      worker.onerror = worker.onmessageerror = () => finish(Error("Не удалось запустить локальное распознавание."));
      worker.onmessage = ({ data }) => {
        if (data.jobId !== jobId) return;
        if (data.status === "progress") progress(action === "recognize" ? `Распознаём текст… ${Math.round(data.data.progress * 100)}%` : "Готовим локальный распознаватель…");
        else if (data.status === "resolve") finish(undefined, data.data);
        else if (data.status === "reject") finish(Error("Ошибка локального распознавания. Повторите попытку."));
      };
      if (signal.aborted) abort();
      else worker.postMessage({ jobId, workerId: "ocr", action, payload }, transfer);
    });
  }
  try {
    await call("load", { options: { lstmOnly: true, corePath: new URL(coreUrl, location.href).href, logging: false } });
    const langs = await Promise.all(language.split("+").map(async code => {
      const response = await fetch(urls[code as keyof typeof urls], { signal, cache: "no-store" }).catch(() => {
        signal.throwIfAborted();
        throw Error("Не удалось загрузить языковые данные. Повторите попытку.");
      });
      if (!response.ok) throw Error("Не удалось загрузить языковые данные. Повторите попытку.");
      return { code, data: new Uint8Array(await response.arrayBuffer()) };
    }));
    await call("loadLanguage", { langs, options: { cacheMethod: "none", lstmOnly: true, gzip: true } }, langs.map(l => l.data.buffer));
    await call("initialize", { langs: language, oem: 1 });
    await call("setParameters", { params: { tessedit_pageseg_mode: "3" } });
    return {
      async recognize(image: Blob, textOnly: boolean) {
        const bytes = await image.arrayBuffer();
        const result = await call<{ text: string; pdf: Uint8Array }>("recognize", {
          image: new Uint8Array(bytes), options: { pdfTextOnly: textOnly }, output: { text: true, pdf: true },
        }, [bytes]);
        return { text: result.text.trim(), pdf: result.pdf };
      },
      close() { signal.removeEventListener("abort", close); close(); },
    };
  } catch (error) { signal.removeEventListener("abort", close); close(); throw error; }
}
