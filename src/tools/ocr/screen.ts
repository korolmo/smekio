import type { Screen } from "../../app/registry";
import { execute } from "../document-pdf/client";
import { bindInputs } from "../../app/inputs";
import { asFile } from "../../app/session";
import { inspectSource, recognizeSource, type Source } from "./recognize";
import type { Language } from "./engine";
import "../../app/media.css";
import "../../app/photo-workflow.css";
import "./style.css";
import template from "./view.html?raw";

export function createOcr(): Screen {
  const root = document.createElement("div");
  root.className = "document-pdf ocr-tool";
  root.innerHTML = `<div class="wrap">${template}</div>`;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const input = $<HTMLInputElement>("file"), output = $<HTMLTextAreaElement>("ocr-output"),
    range = $<HTMLInputElement>("pages"), language = $<HTMLSelectElement>("language"), force = $<HTMLInputElement>("force"),
    start = $<HTMLButtonElement>("start");
  let source: Source | undefined, job: AbortController | undefined, life: AbortController | undefined;
  let completed = false, original = "", status = "", error = "", resultNote = "";
  type Recognition = Awaited<ReturnType<typeof recognizeSource>>;
  let resultPdf: { result: Recognition; settings: string } | undefined;
  const settings = () => JSON.stringify([range.value.trim(), language.value, force.checked]);
  const pdfButton = $<HTMLButtonElement>("save-pdf");
  let exporting = false;
  function refresh() {
    const busy = !!job;
    $("drop").hidden = !!source;
    $("source").hidden = !source;
    $("filename").textContent = source?.file.name ?? "";
    $("source-info").textContent = source?.pages ? `${source.pages} стр.` : "Фото";
    $("pdf-controls").hidden = !source?.pages;
    $("settings").hidden = !source;
    $("cancel").hidden = !busy;
    $("result").hidden = !completed;
    $("status").textContent = status;
    $("result-note").textContent = resultNote;
    $("result-note").hidden = !resultNote;
    $("error").textContent = error;
    $("error").hidden = !error;
    for (const id of ["choose", "replace", "clear", "start", "pages", "language", "force", "ocr-output", "copy", "save"]) {
      $<HTMLButtonElement>(id).disabled = busy;
    }
    $<HTMLButtonElement>("copy").disabled = busy || !output.value;
    $<HTMLButtonElement>("save").disabled = busy || !output.value;
    const stale = resultPdf && resultPdf.settings !== settings();
    pdfButton.disabled = busy || !resultPdf || !!stale;
    pdfButton.textContent = exporting ? "Собираем PDF…" : "Скачать PDF с поиском";
    $("pdf-note").textContent = !resultPdf ? "" : stale
      ? "Параметры изменились. Чтобы скачать PDF, распознайте текст повторно."
      : "В PDF можно искать и копировать текст. Правки из поля сохраняются только в TXT." +
        (resultPdf.result.preserved ? " На страницах с готовым текстом PDF сохранит исходный слой." : "");
    $("pdf-note").hidden = !resultPdf;
    start.textContent = completed ? "Распознать повторно" : "Распознать";
  }
  const canDiscard = () => !completed || output.value === original || confirm("Удалить внесённые изменения текста?");
  function resetResult() { completed = false; resultPdf = undefined; original = output.value = resultNote = ""; }
  function assign(next: Source) {
    source = next; resetResult(); range.value = next.pages && next.pages <= 30 ? (next.pages === 1 ? "1" : `1-${next.pages}`) : "";
    force.checked = false; error = ""; status = "Файл готов к обработке."; refresh();
  }
  function cancel() { exporting = false; job?.abort(); job = undefined; status = "Обработка отменена. Можно повторить."; refresh(); }
  async function perform(task: (signal: AbortSignal) => Promise<void>) {
    if (job) return;
    const controller = job = new AbortController();
    error = ""; refresh();
    try { await task(controller.signal); }
    catch (e) { if (!controller.signal.aborted) { error = e instanceof Error ? e.message : "Не удалось обработать файл."; status = ""; } }
    finally { if (job === controller) { exporting = false; job = undefined; refresh(); } }
  }
  function receiveFiles(files: File[]) {
    if (!files.length || job) return;
    if (files.length !== 1) { error = "Выберите один файл."; refresh(); return; }
    if (!canDiscard()) return;
    void perform(async signal => {
      status = "Проверяем файл…"; refresh();
      const next = await inspectSource(files[0], signal);
      signal.throwIfAborted(); assign(next);
    });
  }
  $("choose").onclick = $("replace").onclick = () => input.click();
  input.onchange = () => { receiveFiles(Array.from(input.files ?? [])); input.value = ""; };
  $("clear").onclick = () => {
    if (!canDiscard()) return;
    source = undefined; resetResult(); status = error = ""; refresh(); $("choose").focus();
  };
  $("cancel").onclick = cancel;
  start.onclick = () => {
    if (!source || !canDiscard()) return;
    const current = source;
    void perform(async signal => {
      status = "Подготавливаем файл…"; refresh();
      const result = await recognizeSource(current, range.value, force.checked, language.value as Language, signal,
        value => { if (!signal.aborted) { status = value; refresh(); } });
      signal.throwIfAborted();
      completed = true; original = output.value = result.text;
      resultPdf = original.trim() ? { result, settings: settings() } : undefined;
      status = result.text.trim() ? "Текст готов. Проверьте результат." : "Текст не найден. Попробуйте другой язык или более чёткий снимок.";
      if (result.empty.length) status += ` Нет текста на страницах: ${result.empty.join(", ")}.`;
      resultNote = status;
      refresh();
      if (root.isConnected) {
        const title = $("result-title");
        title.focus({ preventScroll: true });
        title.scrollIntoView({ block: "start" });
      }
    });
  };
  range.oninput = language.onchange = force.onchange = output.oninput = refresh;
  $("copy").onclick = async () => {
    try { await navigator.clipboard.writeText(output.value); status = "Текст скопирован."; }
    catch { output.focus(); output.select(); status = "Текст выделен. Скопируйте его с клавиатуры."; }
    refresh();
  };
  function download(blob: Blob, suffix: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url;
    link.download = (source?.file.name.replace(/\.[^.]+$/, "") || "Текст") + suffix;
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $("save").onclick = () => download(new Blob([output.value], { type: "text/plain;charset=utf-8" }), ".txt");
  pdfButton.onclick = () => {
    if (!source || !resultPdf || settings() !== resultPdf.settings) return;
    const { result } = resultPdf, file = source.file;
    void perform(async signal => {
      exporting = true;
      status = "Собираем PDF с поиском…"; refresh();
      const bytes = result.photo ?? await execute({ kind: "searchable", files: [file], pages: result.pages }, signal);
      signal.throwIfAborted();
      download(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), "-поиск.pdf");
      status = "PDF готов. Откройте скачанный файл и проверьте поиск.";
    });
  };
  function suspend() { life?.abort(); if (job) cancel(); root.remove(); }
  return {
    activate(host) { life = new AbortController(); host.replaceChildren(root); bindInputs(root, receiveFiles, life.signal); refresh(); },
    suspend,
    dispose() { suspend(); source = undefined; resetResult(); },
    async receive(input, signal) {
      if (input.to !== "ocr") return "invalid";
      if (job || !canDiscard()) return "cancelled";
      const next = await inspectSource(asFile(input.image), signal);
      signal.throwIfAborted(); assign(next); return "accepted";
    },
  };
}
