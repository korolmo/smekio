import type { Screen } from "../../app/registry";
import { bindInputs } from "../../app/inputs";
import { prefs } from "../../app/preferences";
import { execute } from "./client";
import { checkSize, compatibilityWarning, limits } from "./limits";
import { parseRanges } from "./ranges";
import { installVisualPages } from "./visual";
import template from "./view.html?raw";
import "../../app/media.css";
import "../../app/photo-workflow.css";
import "./style.css";

type Row = { file: File; pages?: number; error?: string };
type Output = { url: string; blob: Blob; name: string; pages: number; files: number };
const message = (error: unknown) => error instanceof Error ? error.message : "Не удалось обработать PDF.";
const size = (bytes: number) => bytes >= 1024 * 1024
  ? `${(bytes / (1024 * 1024)).toLocaleString("ru", { maximumFractionDigits: 2 })} МиБ`
  : `${Math.max(1, Math.ceil(bytes / 1024))} КиБ`;

export function createDocumentPdf(kind: "merge" | "split"): Screen {
  const merge = kind === "merge";
  const root = document.createElement("div");
  root.className = `document-pdf ${kind}`;
  root.innerHTML = `<div class="wrap">${template}</div>`;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const file = $<HTMLInputElement>("file"), ranges = $<HTMLInputElement>("ranges"), mode = $<HTMLSelectElement>("mode"),
    choose = $<HTMLButtonElement>("choose"), build = $<HTMLButtonElement>("build"), save = $<HTMLAnchorElement>("save"),
    rows: Row[] = [];
  let life: AbortController | undefined, job: AbortController | undefined, output: Output | undefined;
  const warning = $("error");
  let status = "", problem = "";
  let visualMode = false;
  const visual = installVisualPages(root, () => { resetResult(); problem = ""; status = ""; updateControls(); });
  file.multiple = merge;
  root.querySelector("h1")!.textContent = merge ? "Объединить PDF" : "Разделить PDF";
  root.querySelector(".tool-icon path")!.setAttribute("d", merge
    ? "M3 3h7v10H3Zm11 0h7v10h-7ZM5 16v2h14v-2m-7 2v3"
    : "M9 3h6v10H9Zm3 10v3m-7 5v-5h14v5M3 21h4m10 0h4");
  $("drop-title").textContent = merge ? "Добавьте два или больше PDF" : "Добавьте один PDF";
  $("settings-title").textContent = merge ? "Порядок объединения" : "Выбор страниц";
  $("instructions").textContent = merge ? "Переместите документы вверх или вниз. Страницы каждого файла сохранят свой порядок." : "Выберите страницы по номерам или миниатюрам.";
  $("split-options").hidden = merge;
  $("limits").textContent = merge ? "До 20 документов, 32 МиБ на файл, 64 МиБ вместе и 500 страниц. Результат до 96 МиБ." : "Один PDF до 32 МиБ и 500 страниц. Результат до 96 МиБ.";
  $("add").textContent = merge ? "Добавить PDF" : "Заменить PDF";
  build.textContent = merge ? "Объединить PDF" : "Разделить PDF";

  function resetResult() {
    if (output) URL.revokeObjectURL(output.url);
    output = undefined;
    save.removeAttribute("href");
  }
  function button(label: string, text: string, disabled: boolean, action: () => void) {
    const b = document.createElement("button");
    b.className = "soft";
    b.type = "button";
    b.textContent = text;
    b.setAttribute("aria-label", label);
    b.disabled = disabled;
    b.onclick = action;
    return b;
  }
  function pending() { return rows.some(row => row.pages === undefined && !row.error); }
  function focusVisual() {
    if (!visualMode || !rows[0]?.pages) return;
    const title = $("visual-title");
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: "start" });
  }
  function selection() {
    if (merge || !rows[0]?.pages) return;
    if (visualMode) {
      const pages = visual.selected().map(page => page.number);
      if (!pages.length) throw Error("Выберите хотя бы одну страницу.");
      return [pages];
    }
    return parseRanges(ranges.value, rows[0].pages);
  }
  function updateControls() {
    const busy = !!job, total = rows.reduce((sum, row) => sum + (row.pages ?? 0), 0);
    let groups: number[][] | undefined, issue = "";
    if (!merge && rows[0]?.pages) {
      try { groups = selection(); } catch (error) { issue = message(error); }
    }
    if (merge && total > limits.pages) issue = `Вместе можно объединить до ${limits.pages} страниц.`;
    const selected = groups?.flat().length ?? 0;
    const resultCount = visualMode ? 1 : mode.value === "pages" ? selected : mode.value === "ranges" ? groups?.length : 1;
    $("mode-help").textContent = mode.value === "ranges" ? "Например, 1–3, 5 даст два PDF в ZIP."
      : mode.value === "pages" ? "Каждая выбранная страница будет отдельным PDF в ZIP."
      : "Все выбранные страницы попадут в один PDF.";
    $("selection").textContent = issue || (groups ? `Выбрано ${selected} стр. · ${resultCount} PDF` : "Количество появится после проверки документа.");
    ranges.setAttribute("aria-invalid", String(!!issue && !merge));
    ranges.disabled = busy || !rows[0]?.pages;
    mode.disabled = busy || !rows[0]?.pages;
    $<HTMLButtonElement>("visual-mode").disabled = busy;
    $<HTMLButtonElement>("number-mode").disabled = busy;
    visual.setBusy(busy);
    build.textContent = merge ? "Объединить PDF" : visualMode ? "Создать PDF из выбранных страниц" : "Разделить PDF";
    choose.disabled = busy;
    $<HTMLButtonElement>("add").disabled = busy;
    file.disabled = choose.disabled;
    $<HTMLButtonElement>("clear").disabled = busy;
    $("resume").hidden = busy || !pending();
    $("cancel").hidden = !busy;
    $("progress").hidden = !busy;
    build.disabled = busy || pending() || rows.some(row => !!row.error) || !!issue ||
      (merge ? rows.length < 2 : !groups);
    $("count").textContent = `${rows.length} PDF · ${total} стр.`;
    warning.hidden = !problem && !(merge && issue);
    warning.textContent = problem || issue;
    root.querySelector<HTMLElement>(".fox")!.hidden = !prefs.value.fox || !warning.hidden || busy;
    $("status").textContent = status;
    $("result").hidden = busy || !output;
    build.className = output && !busy ? "soft" : "main";
    if (output && !busy) {
      $("size").textContent = `${output.pages} стр. · ${output.files} PDF · ${output.blob.size.toLocaleString("ru-RU")} байт`;
      save.href = output.url;
      save.download = output.name;
      save.textContent = output.name.endsWith(".zip") ? "Скачать ZIP ↓" : "Скачать PDF ↓";
      const advice = output.name.endsWith(".pdf") ? compatibilityWarning(output.blob.size) : "";
      $("compatibility").textContent = advice;
      $("compatibility").hidden = !advice;
    } else save.removeAttribute("href");
  }
  function render() {
    // До выбора файла настройки могут быть на несколько экранов ниже кнопки.
    const anchor = rows.length ? $("status") : $("drop");
    if (warning.previousElementSibling !== anchor) anchor.after(warning);
    $("list").hidden = !rows.length;
    $("drop").hidden = !!rows.length;
    if (!merge) visual.setDocument(rows[0]?.pages ? rows[0].file : undefined, rows[0]?.pages);
    const list = $("documents");
    list.replaceChildren();
    rows.forEach((row, i) => {
      const li = document.createElement("li"), icon = document.createElement("span"), name = document.createElement("div"),
        info = document.createElement("small"), actions = document.createElement("div");
      icon.className = "file-icon";
      icon.textContent = "PDF";
      name.className = "file-name";
      name.textContent = row.file.name;
      info.className = "file-info";
      info.textContent = row.error ?? `${size(row.file.size)} · ${row.pages === undefined ? "Ожидает проверки" : `${row.pages} стр.`}`;
      info.classList.toggle("file-error", !!row.error);
      name.append(info);
      actions.className = "file-actions";
      function move(delta: number) {
        rows.splice(i, 1);
        rows.splice(i + delta, 0, row);
        resetResult();
        problem = "";
        status = `${row.file.name}, документ ${i + delta + 1} из ${rows.length}.`;
        render();
        const buttons = list.children[i + delta].querySelectorAll<HTMLButtonElement>("button");
        (buttons[delta < 0 ? 0 : 1].disabled ? buttons[delta < 0 ? 1 : 0] : buttons[delta < 0 ? 0 : 1]).focus();
      }
      if (merge) actions.append(button(`Выше — ${row.file.name}`, "↑", !!job || i === 0, () => move(-1)),
        button(`Ниже — ${row.file.name}`, "↓", !!job || i === rows.length - 1, () => move(1)));
      actions.append(button(`Удалить — ${row.file.name}`, "×", !!job, () => {
        rows.splice(i, 1);
        if (!merge) ranges.value = "";
        resetResult(); problem = ""; status = "Файл убран из списка."; render();
        const next = list.children[Math.min(i, rows.length - 1)]?.querySelector<HTMLButtonElement>("button:last-child");
        (next ?? choose).focus();
      }));
      li.append(icon, name, actions);
      list.append(li);
    });
    updateControls();
  }
  function stop(report: boolean) {
    const active = job;
    job = undefined;
    active?.abort();
    if (active && report) { status = "Обработка отменена. Список сохранён."; problem = ""; render(); }
  }
  async function inspect() {
    if (job || !pending()) return;
    const active = job = new AbortController();
    problem = "";
    try {
      for (const row of rows) {
        if (row.pages !== undefined || row.error) continue;
        status = `Проверяем ${row.file.name}…`;
        render();
        try {
          const count = await execute({ kind: "inspect", files: [row.file] }, active.signal);
          if (job !== active) return;
          row.pages = count;
          if (!merge && !ranges.value) ranges.value = count === 1 ? "1" : `1-${count}`;
        } catch (error) {
          if (job !== active) return;
          row.error = message(error);
        }
      }
      status = "Проверка завершена.";
    } finally {
      if (job === active) { job = undefined; render(); focusVisual(); }
    }
  }
  function receive(files: File[]) {
    if (!files.length) return;
    if (job) { problem = "Дождитесь окончания обработки или отмените её."; updateControls(); return; }
    try {
      if (!merge && files.length !== 1) throw Error("Для разделения нужен один PDF.");
      checkSize(merge ? [...rows.map(row => row.file), ...files] : files);
    } catch (error) {
      problem = message(error);
      updateControls();
      if (!rows.length) choose.focus();
      warning.scrollIntoView({ block: "nearest" });
      return;
    }
    if (!merge && rows.length) { void replace(files[0]); return; }
    rows.push(...files.map(file => ({ file })));
    resetResult(); problem = ""; status = ""; render(); void inspect();
  }
  async function replace(file: File) {
    const active = job = new AbortController();
    let replaced = false;
    problem = ""; status = `Проверяем ${file.name}…`; render();
    try {
      const pages = await execute({ kind: "inspect", files: [file] }, active.signal);
      if (job !== active) return;
      rows.splice(0, 1, { file, pages });
      replaced = true;
      ranges.value = pages === 1 ? "1" : `1-${pages}`;
      resetResult(); status = "Документ заменён.";
    } catch (error) {
      if (job === active) { problem = message(error); status = "Прежний документ сохранён."; }
    } finally {
      if (job === active) { job = undefined; render(); if (replaced) focusVisual(); }
    }
  }
  async function produce() {
    if (build.disabled) return;
    const active = job = new AbortController();
    resetResult(); problem = ""; status = "Создаём документы…"; render();
    try {
      const files = rows.map(row => row.file), groups = selection(), pages = groups?.flat();
      let blob: Blob, name: string, count = 1;
      if (merge) {
        const bytes = await execute({ kind: "merge", files }, active.signal);
        blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
        name = "smekio-merged.pdf";
      } else if (visualMode) {
        const bytes = await execute({ kind: "edit", files, pages: visual.selected() }, active.signal);
        blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
        name = "smekio-edited-pages.pdf";
      } else if (mode.value === "pdf") {
        const bytes = await execute({ kind: "extract", files, pages: pages! }, active.signal);
        blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
        name = "smekio-pages.pdf";
      } else {
        const parts = mode.value === "pages" ? pages!.map(page => [page]) : groups!;
        const names = parts.map(part => `Стр-${part[0]}${part.length > 1 ? `-${part.at(-1)}` : ""}.pdf`);
        count = parts.length;
        blob = await execute({ kind: "archive", files, groups: parts, names }, active.signal);
        name = "smekio-pages.zip";
      }
      if (job !== active) return;
      output = { blob, url: URL.createObjectURL(blob), name, files: count,
        pages: merge ? rows.reduce((sum, row) => sum + row.pages!, 0) : pages!.length };
      status = "Документ готов к скачиванию.";
    } catch (error) {
      if (job === active) { problem = message(error); status = ""; }
    } finally {
      if (job === active) {
        job = undefined;
        render();
        if (output) save.focus();
      }
    }
  }
  choose.onclick = $("add").onclick = () => file.click();
  file.onchange = () => { const files = Array.from(file.files ?? []); file.value = ""; receive(files); };
  $("clear").onclick = () => { rows.length = 0; ranges.value = ""; resetResult(); problem = ""; status = "Список очищен."; render(); choose.focus(); };
  $("resume").onclick = () => void inspect();
  $("cancel").onclick = () => {
    stop(true);
    if (pending()) $("resume").focus();
    else if (output) save.focus();
    else build.focus();
  };
  build.onclick = () => void produce();
  ranges.oninput = mode.onchange = () => { resetResult(); problem = ""; status = ""; updateControls(); };
  function changeMethod(value: boolean) {
    if (job || merge) return;
    if (value === visualMode) { if (value) focusVisual(); return; }
    visualMode = value;
    $("number-mode").setAttribute("aria-pressed", String(!value));
    $("visual-mode").setAttribute("aria-pressed", String(value));
    $("number-options").hidden = value;
    $("visual-help").hidden = !value;
    visual.setMode(value);
    resetResult(); problem = ""; status = ""; updateControls();
    if (value) focusVisual();
  }
  $("visual-mode").onclick = () => changeMethod(true);
  $("number-mode").onclick = () => changeMethod(false);
  $("visual-jump").onclick = () => build.focus();
  return {
    activate(host) {
      life?.abort(); life = new AbortController();
      host.replaceChildren(root);
      bindInputs(root, receive, life.signal); render(); visual.activate();
    },
    suspend() { stop(true); visual.suspend(); life?.abort(); },
    dispose() { stop(false); visual.suspend(); life?.abort(); resetResult(); rows.length = 0; visual.setDocument(); },
  };
}
