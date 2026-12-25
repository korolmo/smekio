import type { Screen } from "../../app/registry";
import { bindInputs } from "../../app/inputs";
import { prefs } from "../../app/preferences";
import { checkSize } from "../document-pdf/limits";
import { parsePdfLimit } from "../pdf-limit";
import { execute } from "./client";
import type { CompressionResult, DocumentInfo } from "./operations";
import { installComparison } from "./comparison";
import template from "./view.html?raw";
import "../../app/media.css";
import "../../app/photo-workflow.css";
import "../document-pdf/style.css";
import "./style.css";

const size = (n: number) => n.toLocaleString("ru-RU") + " байт";
const message = (e: unknown) => e instanceof Error ? e.message : "Не удалось обработать PDF.";
export function createPdfCompression(): Screen {
  const root = document.createElement("div");
  root.className = "document-pdf pdf-compress";
  root.innerHTML = `<div class="wrap">${template}</div>`;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const input = $<HTMLInputElement>("file"), limit = $<HTMLInputElement>("pdf-limit"), unit = $<HTMLSelectElement>("pdf-unit"),
    choose = $<HTMLButtonElement>("choose"), build = $<HTMLButtonElement>("build"), save = $<HTMLAnchorElement>("save"), original = $<HTMLAnchorElement>("original");
  let file: File | undefined, info: DocumentInfo | undefined, originalUrl = "", job: AbortController | undefined, life: AbortController | undefined;
  let output: { blob: Blob; url: string; result: CompressionResult; target: number | null } | undefined;
  let status = "", problem = "";
  const target = () => parsePdfLimit(limit.value, unit.value);
  const comparison = installComparison(root, () => file && info && output && output.result.changed ? { source: file, copy: output.blob, pages: info.pages } : undefined);
  function resetResult() {
    comparison.close();
    if (output) URL.revokeObjectURL(output.url);
    output = undefined; save.removeAttribute("href");
  }
  function resetSource() {
    resetResult();
    if (originalUrl) URL.revokeObjectURL(originalUrl);
    originalUrl = ""; original.removeAttribute("href"); file = undefined; info = undefined;
  }
  function assignSource(next: File, verified?: DocumentInfo) {
    resetSource(); file = next; info = verified; originalUrl = URL.createObjectURL(next);
  }
  function refresh() {
    const busy = !!job, invalid = Number.isNaN(target());
    $("drop").hidden = !!file;
    $("source").hidden = !file;
    $("filename").textContent = file?.name ?? "";
    $("source-size").textContent = file ? size(file.size) : "";
    $("source-info").textContent = info ? `${info.pages} стр. · Фото для сжатия: ${info.eligible} · Остальные изображения: ${info.skipped}` : "";
    original.hidden = !file || busy;
    if (file && !busy) { original.href = originalUrl; original.download = file.name; } else original.removeAttribute("href");
    choose.disabled = input.disabled = busy;
    $<HTMLButtonElement>("replace").disabled = $<HTMLButtonElement>("clear").disabled = busy;
    limit.disabled = unit.disabled = busy;
    limit.setAttribute("aria-invalid", String(invalid));
    $("limit-error").hidden = !invalid;
    $("limit-error").textContent = invalid ? "Введите положительное число (не менее 1 байта) или оставьте поле пустым." : "";
    build.disabled = busy || !info || invalid;
    build.className = output && !busy ? "soft" : "main";
    $("resume").hidden = busy || !file || !!info;
    $("cancel").hidden = $("progress").hidden = !busy;
    $("status").textContent = status;
    const errorAnchor = file ? $("status") : $("drop");
    if ($("error").previousElementSibling !== errorAnchor) errorAnchor.after($("error"));
    $("error").hidden = !problem;
    $("error").textContent = problem;
    root.querySelector<HTMLElement>(".fox")!.hidden = !prefs.value.fox || !!problem || busy;
    $("result").hidden = busy || !output;
    if (!busy && output && file) {
      const { result, blob, target: maximum } = output;
      const reduced = result.changed > 0, unmet = maximum !== null && blob.size > maximum;
      $("result-title").textContent = result.state === "fit" ? "Уже подходит" : reduced ? "PDF уменьшен" : "Сжать не удалось";
      $("size").textContent = `До: ${size(file.size)} · После: ${size(blob.size)}`;
      const saved = file.size - blob.size, percent = saved / file.size * 100;
      const savings = percent < 0.01 ? "менее 0,01%" : percent.toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + "%";
      $("difference").textContent = reduced ? `Экономия: ${size(saved)} (${savings}) · Сжато фото: ${result.changed}` : "Исходный PDF сохранён без изменений.";
      $("limit-result").textContent = maximum !== null ? (unmet ? `Лимит ${size(maximum)} не достигнут. ${reduced ? "Доступна уменьшенная копия." : "Сохранён исходный файл."} Увеличьте лимит или очистите поле и повторите.` : `Лимит соблюдён · до ${size(maximum)}.`) : reduced ? "Уменьшение выполнено." : "Подходящие JPEG уже компактны или отсутствуют.";
      $("limit-result").dataset.unmet = String(unmet);
      $("quality-note").hidden = $("compare").hidden = !reduced;
      save.href = output.url;
      save.download = reduced ? "smekio-compressed.pdf" : file.name;
      save.textContent = reduced ? (unmet ? "Скачать уменьшенный PDF ↓" : "Скачать PDF ↓") : "Скачать исходный PDF ↓";
    } else save.removeAttribute("href");
  }
  function start(text: string) {
    job = new AbortController(); problem = ""; status = text;
    $("progress").removeAttribute("value"); refresh(); return job;
  }
  function stop(report: boolean) {
    const previous = job; job = undefined; previous?.abort();
    if (previous && report) { status = "Обработка отменена. Документ сохранён."; problem = ""; refresh(); }
  }
  async function inspect(next: File, replacement: boolean) {
    if (job) return;
    if (!replacement && next !== file) assignSource(next);
    const active = start(`Проверяем ${next.name}…`);
    try {
      const verified = await execute({ kind: "inspect", file: next }, active.signal);
      if (job !== active) return;
      if (replacement) assignSource(next, verified); else info = verified;
      status = "Документ проверен.";
    } catch (e) {
      if (job === active) { problem = message(e); status = replacement ? "Прежний документ сохранён." : "Исходный документ сохранён."; }
    } finally { if (job === active) { job = undefined; refresh(); } }
  }
  function receive(files: File[]) {
    if (!files.length || job) return;
    try { if (files.length !== 1) throw Error("Выберите один PDF."); checkSize(files); }
    catch (e) { problem = message(e); if (file) status = "Прежний документ сохранён."; refresh(); $("error").scrollIntoView({ block: "nearest" }); return; }
    void inspect(files[0], !!file);
  }
  async function produce() {
    if (build.disabled || !file || !info || job) return;
    const source = file, maximum = target();
    resetResult();
    const active = start("Сжимаем PDF…");
    try {
      const result = await execute({ kind: "compress", file: source, target: maximum }, active.signal, progress => {
        if (job !== active) return;
        status = `Обрабатываем JPEG ${progress.image} из ${progress.images} · попытка ${progress.attempt} из ${progress.attempts}`;
        $("status").textContent = status;
        const bar = $<HTMLProgressElement>("progress");
        bar.max = progress.images * progress.attempts;
        bar.value = (progress.attempt - 1) * progress.images + progress.image - 1;
      });
      if (job !== active) return;
      const { bytes, ...metadata } = result;
      const blob = bytes ? new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }) : source;
      output = { blob, url: URL.createObjectURL(blob), result: metadata, target: maximum };
      status = result.changed ? "Обработка завершена. Проверьте копию." : "Проверка завершена.";
    } catch (e) { if (job === active) { problem = message(e); status = "Исходный документ сохранён."; } }
    finally { if (job === active) { job = undefined; refresh(); if (output) save.focus(); } }
  }
  choose.onclick = $("replace").onclick = () => input.click();
  input.onchange = () => { const files = Array.from(input.files ?? []); input.value = ""; receive(files); };
  $("clear").onclick = () => { stop(false); resetSource(); status = "Список очищен."; problem = ""; refresh(); choose.focus(); };
  $("resume").onclick = () => { if (file) void inspect(file, false); };
  $("cancel").onclick = () => { stop(true); if (info) build.focus(); else $("resume").focus(); };
  build.onclick = () => void produce();
  $("compare").onclick = () => comparison.open();
  limit.oninput = unit.onchange = () => { resetResult(); if (info) { status = ""; problem = ""; } refresh(); };
  return {
    activate(host) { life?.abort(); life = new AbortController(); host.replaceChildren(root); bindInputs(root, receive, life.signal); refresh(); },
    suspend() { comparison.close(); stop(true); life?.abort(); },
    dispose() { stop(false); life?.abort(); resetSource(); },
    setSearchLimit(kb) { limit.value = String(kb); unit.value = "1000"; refresh(); },
  };
}
