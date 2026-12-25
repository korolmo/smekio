import { installPreview } from "./preview";
import { parsePdfLimit } from "../pdf-limit";
import { asFile } from "../../app/session";
import type { Receiver } from "../../app/transfer";
import "./style.css";
import "../../app/media.css";
import "../../app/photo-workflow.css";
import template from "./view.html?raw";
import { Pdf } from "./pdf";
import { compatibilityWarning } from "../document-pdf/limits";
import { photo, encode } from "./photo";
import { prefs } from "../../app/preferences";
import { bindInputs } from "../../app/inputs";
import { run } from "../../app/jobs";
import { bindResultShare } from "../../share";
export type Row = {
  file: File;
  li: HTMLLIElement;
  turns: number;
  state: string;
  source?: Awaited<ReturnType<typeof photo>>;
  message?: string;
  layoutError?: boolean;
};
export type Sheet = ReturnType<typeof Pdf.layout>;
type Job = { cancelled: boolean };
export function createPdf() {
  const root = document.createElement("div");
  root.className = "pdf-tool";
  root.innerHTML = '<div class="wrap">' + template + "</div>";
  function $(s: "#preview" | "#omit" | "#removeAll"): HTMLDialogElement;
  function $(s: "#orientation" | "#format" | "#margin" | "#pdf-unit"): HTMLSelectElement;
  function $(s: "#progress"): HTMLProgressElement;
  function $(s: "#settings"): HTMLDetailsElement;
  function $(s: "#save"): HTMLAnchorElement;
  function $(s: "#file" | "#accept" | "#pdf-limit"): HTMLInputElement;
  function $(s: "#options" | "#pdf-limit-options"): HTMLFieldSetElement;
  function $(s: string): HTMLButtonElement;
  function $(s: string): HTMLElement {
    return root.querySelector<HTMLElement>(s)!;
  }
  const rows: Row[] = [],
    file = $("#file"),
    save = $("#save"),
    build = $("#build"),
    statusBox = $("#status");
  let task: Job | null = null,
    output: { url: string; blob: Blob; copies: Map<Row, Blob> } | null = null,
    life = new AbortController();
  const refreshShare = bindResultShare($("#share"), $("#share-status"), save.download, () => root.isConnected && !task ? output?.blob : undefined);
  $("#settings").open = matchMedia("(min-width:801px)").matches;
  const options = () => ({
    format: $("#format").value,
    orientation: $("#orientation").value,
    margin: Number($("#margin").value),
  });
  const qualities = [0.92, 0.86, 0.80, 0.74, 0.68];
  function limitBytes(): number | null {
    return parsePdfLimit($("#pdf-limit").value, $("#pdf-unit").value);
  }
  function box(row: Row) {
    const { width: w, height: h } = row.source!;
    return row.turns % 2 ? Pdf.layout(h, w, options()) : Pdf.layout(w, h, options());
  }
  function label(n: number) {
    return (
      n +
      " " +
      (n % 100 >= 11 && n % 100 <= 14
        ? "страниц"
        : n % 10 === 1
          ? "страница"
          : [2, 3, 4].includes(n % 10)
            ? "страницы"
            : "страниц")
    );
  }
  function release(canvas?: HTMLCanvasElement) {
    if (canvas) canvas.width = canvas.height = 0;
  }
  const thumbnails = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const row = rows.find((item) => item.li === entry.target);
        const target = row?.source?.canvas;
        if (!row || !target) continue;
        if (!entry.isIntersecting) {
          release(target);
          continue;
        }
        if (target.width) continue;
        void run(async (signal) => {
          const valid = () => !signal.aborted && row.source?.canvas === target && inView(row);
          if (target.width || !valid()) return;
          const { canvas } = await photo(row.file, valid, 0, true);
          try {
            if (!valid()) return;
            target.width = canvas.width;
            target.height = canvas.height;
            target.getContext("2d")?.drawImage(canvas, 0, 0);
          } finally {
            release(canvas);
          }
        }, life.signal).catch(() => {
          /* Повторить просмотр можно кнопкой страницы. */
        });
      }
    },
    { rootMargin: "150px" },
  );
  function inView(row: Row) {
    const rect = row.li.getBoundingClientRect();
    return row.li.isConnected && rect.bottom >= -150 && rect.top <= innerHeight + 150;
  }
  function resetResult() {
    save.removeAttribute("href");
    if (output?.url) URL.revokeObjectURL(output.url);
    output = null;
    refreshShare();
    $("#result").hidden = true;
    $("#compatibility").hidden = true;
    $("#size").textContent = "";
    $("#limit-result").hidden = $("#readability").hidden = $("#review").hidden = true;
    $("#limit-result").textContent = "";
    delete $("#size").dataset.bytes;
    $("#error").hidden = true;
    statusBox.textContent = "";
  }
  function problem(message: string) {
    $("#error").textContent = message;
    $("#error").hidden = false;
  }
  function sheet(b: Sheet, content: HTMLElement, scale: number, turns = 0) {
    const paper = document.createElement("span");
    paper.className = "sheet";
    paper.style.width = b.width * scale + "px";
    paper.style.height = b.height * scale + "px";
    const w = turns % 2 ? b.h : b.w,
      h = turns % 2 ? b.w : b.h;
    Object.assign(content.style, {
      width: w * scale + "px",
      height: h * scale + "px",
      left: "50%",
      top: "50%",
      transform: "translate(-50%, -50%) rotate(" + turns * 90 + "deg)",
    });
    paper.append(content);
    return paper;
  }
  function controls() {
    refreshShare();
    const opt = options(),
      isPhoto = opt.format === "photo";
    $("#paper").hidden = isPhoto;
    $("#summary").textContent = isPhoto
      ? "По фото · Без полей"
      : "A4 · " +
        $("#orientation").selectedOptions[0].text +
        " · " +
        $("#margin").selectedOptions[0].text;
    $("#note").textContent = isPhoto
      ? "Лист повторяет пропорции снимка. Длинная сторона — 297 мм."
      : "Фото поместится целиком. По краям может остаться свободное место.";
    const n = rows.length;
    $("#count").textContent = label(n);
    $("#list").hidden = !n;
    $("#drop").hidden = !!n;
    const transparent = rows.flatMap((r, i) =>
      r.source?.alpha && r.state === "ready" ? [i + 1] : [],
    );
    $("#matte").hidden = !transparent.length;
    $("#alpha").textContent =
      "Прозрачные участки на белом листе. Страницы — " + transparent.join(", ") + ".";
    const ready = rows.filter((r) => r.state === "ready").length;
    const waiting = rows.some((r) => r.state === "waiting");
    const blocked = rows.some((r) => r.layoutError);
    const invalidLimit = Number.isNaN(limitBytes());
    $("#limit-error").hidden = !invalidLimit;
    $("#limit-error").textContent = invalidLimit ? "Введите положительное число (не менее 1 байта) или оставьте поле пустым." : "";
    $("#pdf-limit").setAttribute("aria-invalid", String(invalidLimit));
    for (const target of ["#add", "#clear", "#options", "#pdf-limit-options", "#accept", "#choose"])
      $(target).disabled = !!task;
    $("#resume").hidden = !!task || !waiting;
    $("#cancel").hidden = $("#progress").hidden = !task;
    $("#cancel").disabled = !!task?.cancelled;
    build.hidden = !!task || waiting || !!output;
    build.disabled =
      !!task || waiting || blocked || invalidLimit || !ready || !!(transparent.length && !$("#accept").checked);
    build.textContent = ready && ready < n ? "Собрать из " + ready + " фото" : "Собрать PDF";
    if (output) statusBox.textContent = "";
    else if (!task) {
      statusBox.textContent = waiting
        ? "Проверка остановлена. Список сохранён."
        : blocked
          ? "Выберите A4 для узких снимков."
          : ready < n
            ? "Готово " + ready + " из " + n + ". Проверьте файлы с ошибками."
            : "";
    }
  }
  function action(text: string, i: number, handler: () => void, disabled = false) {
    const button = document.createElement("button");
    button.className = "soft";
    button.textContent = text;
    button.setAttribute("aria-label", text + ", страница " + (i + 1));
    button.disabled = !!task || disabled;
    button.onclick = handler;
    return button;
  }
  function paint(row: Row, i: number) {
    const li = row.li,
      number = i + 1;
    li.dataset.state = row.state;
    const thumb = action("Посмотреть", i, () => openPreview(row), row.state !== "ready");
    thumb.className = "thumb";
    const name = document.createElement("div"),
      heading = document.createElement("b"),
      info = document.createElement("p");
    name.className = "name";
    heading.textContent = number + ". " + row.file.name;
    name.append(heading, info);
    thumb.textContent = String(number);
    const actions = document.createElement("div");
    actions.className = "actions";
    row.layoutError = false;
    if (row.state === "ready") {
      try {
        const b = box(row);
        thumb.replaceChildren(
          sheet(b, row.source!.canvas, Math.min(66 / b.width, 84 / b.height), row.turns),
        );
        info.textContent =
          (b.width > b.height ? "Альбомная" : b.width === b.height ? "Квадратная" : "Книжная") +
          (row.source!.alpha ? " · Белый фон" : "");
      } catch (e) {
        row.layoutError = true;
        thumb.disabled = true;
        info.textContent = (e as Error).message;
      }
      actions.append(
        action("Повернуть", i, () => {
          resetResult();
          row.turns = (row.turns + 1) % 4;
          paint(row, i);
          controls();
          row.li.querySelector<HTMLButtonElement>(".actions button")!.focus();
          announce("Страница " + number + ", поворот " + row.turns * 90 + "°");
        }),
      );
    } else {
      info.textContent = row.message || "Ожидает проверки";
      if (row.state === "error") actions.append(action("Повторить", i, () => prepare([row])));
    }
    for (const delta of [-1, 1])
      actions.append(
        action(
          delta === -1 ? "Выше" : "Ниже",
          i,
          () => {
            resetResult();
            rows.splice(i, 1);
            rows.splice(i + delta, 0, row);
            refresh();
            const buttons = li.querySelectorAll<HTMLButtonElement>(".actions button");
            const button = buttons[buttons.length - (delta === -1 ? 3 : 2)];
            const focus = button.disabled
              ? li.querySelector<HTMLButtonElement>(".actions button:enabled")
              : button;
            focus?.focus();
            announce(row.file.name + ", страница " + (number + delta) + " из " + rows.length);
          },
          i + delta < 0 || i + delta >= rows.length,
        ),
      );
    actions.append(
      action("Удалить", i, () => {
        resetResult();
        thumbnails.unobserve(row.li);
        release(row.source?.canvas);
        rows.splice(i, 1);
        refresh();
        const next = rows[Math.min(i, rows.length - 1)];
        (
          next?.li.querySelector<HTMLButtonElement>(".actions button:last-child") || $("#choose")
        ).focus();
        announce("Удалена страница " + number + ". Осталось " + rows.length);
      }),
    );
    li.replaceChildren(thumb, name, actions);
  }
  function refresh() {
    rows.forEach(paint);
    $("#pages").replaceChildren(...rows.map((r) => r.li));
    controls();
  }
  function announce(message: string) {
    $("#announce").textContent = message;
  }
  $("#options").onchange = () => {
    resetResult();
    refresh();
  };
  $("#pdf-limit").oninput = $("#pdf-unit").onchange = () => {
    resetResult();
    controls();
  };
  $("#accept").onchange = () => {
    resetResult();
    controls();
  };
  $("#jump").onclick = () => {
    (output
      ? save
      : task
        ? $("#cancel")
        : !$("#matte").hidden && !$("#accept").checked
          ? $("#accept")
          : build.disabled || build.hidden
            ? statusBox
            : build
    ).focus();
  };
  $("#choose").onclick = $("#add").onclick = () => file.click();
  $("#clear").onclick = () => $("#removeAll").showModal();
  $("#confirmClear").onclick = () => {
    $("#removeAll").close();
    resetResult();
    thumbnails.disconnect();
    for (const row of rows) release(row.source?.canvas);
    rows.length = 0;
    $("#accept").checked = false;
    refresh();
    $("#choose").focus();
  };
  for (const button of root.querySelectorAll<HTMLButtonElement>("dialog > button.soft"))
    button.onclick = () => button.closest("dialog")!.close();
  function receive(files: File[]) {
    if (task || $("dialog[open]")) return;
    const added = Array.from(files, (file) => ({
      file,
      li: document.createElement("li"),
      turns: 0,
      state: "waiting",
    }));
    if (!added.length) return;
    rows.push(...added);
    prepare(added);
  }
  file.onchange = () => {
    receive(Array.from(file.files ?? []));
    file.value = "";
  };
  function start(total: number) {
    resetResult();
    task = { cancelled: false };
    $("#progress").max = total;
    $("#progress").value = 0;
    refresh();
    return task;
  }
  function finish(job: Job) {
    if (job !== task) return;
    task = null;
    refresh();
    if (job.cancelled) statusBox.textContent = "Обработка отменена. Список сохранён.";
  }
  function failRow(row: Row, error: unknown) {
    release(row.source?.canvas);
    row.source = undefined;
    row.state = "error";
    row.message = (error as Error).message || "Не удалось обработать фото.";
  }
  async function prepare(batch: Row[]) {
    if (task) return;
    const job = start(batch.length);
    for (const row of batch) {
      if (job.cancelled) break;
      const i = rows.indexOf(row);
      statusBox.textContent =
        "Проверяем фото " + ($("#progress").value + 1) + " из " + batch.length;
      row.state = "waiting";
      row.message = "Проверяем…";
      paint(row, i);
      try {
        const source = await run(() => photo(row.file, () => !job.cancelled, 0, true, inView(row)), life.signal);
        if (job.cancelled) {
          release(source.canvas);
          break;
        }
        if (source.alpha) $("#accept").checked = false;
        row.source = source;
        row.state = "ready";
        thumbnails.observe(row.li);
      } catch (e) {
        if (!job.cancelled) failRow(row, e);
      }
      if (job.cancelled) break;
      paint(row, i);
      $("#progress").value++;
    }
    finish(job);
    if (!job.cancelled) announce("Проверено " + batch.length + " фото. " + statusBox.textContent);
  }
  $("#cancel").onclick = () => {
    if (!task) return;
    task.cancelled = true;
    $("#cancel").disabled = true;
    statusBox.textContent = "Отменяем…";
  };
  $("#resume").onclick = () => prepare(rows.filter((r) => r.state === "waiting"));
  build.onclick = () => {
    const errors = rows.flatMap((r, i) =>
      r.state === "error" ? [i + 1 + ". " + r.file.name] : [],
    );
    if (!errors.length) return assemble();
    $("#excluded").textContent = "В PDF не попадут следующие файлы\n" + errors.join("\n");
    $("#omit").showModal();
  };
  $("#skip").onclick = () => {
    $("#omit").close();
    assemble();
  };
  async function assemble() {
    if (task || build.disabled) return;
    const selected = rows.filter((r) => r.state === "ready");
    const target = limitBytes();
    const attempts = target === null ? qualities.slice(0, 1) : qualities;
    const job = start(selected.length * attempts.length);
    const valid = () => !job.cancelled && task === job;
    let lastSize: number | undefined;
    try {
      for (const [attempt, quality] of attempts.entries()) {
        const pages: Parameters<typeof Pdf.write>[0] = [];
        const copies = new Map<Row, Blob>();
        let bytes = 0;
        let exceeded = false;
        for (const row of selected) {
          if (!valid()) return;
          const number = rows.indexOf(row) + 1;
          statusBox.textContent = (attempt ? "Подбираем размер PDF" : "Собираем PDF") +
            " · " + (pages.length + 1) + " из " + selected.length;
          let canvas, blob;
          try {
            // Each attempt starts with the selected source at the original working dimensions.
            canvas = (await run(() => photo(row.file, valid, row.turns), life.signal)).canvas;
            if (!valid()) return;
            blob = await run(() => encode(canvas!, quality), life.signal);
            if (!valid()) return;
            pages.push({ blob, w: canvas.width, h: canvas.height, box: box(row) });
          } catch (e) {
            if (valid()) failRow(row, e);
            return;
          } finally {
            release(canvas);
          }
          try {
            bytes = Pdf.addSize(bytes, blob.size);
          } catch (e) {
            if (target === null) throw Error("Страница " + number + ". " + (e as Error).message);
            exceeded = true;
            break;
          }
          copies.set(row, blob);
          $("#progress").value = attempt * selected.length + pages.length;
        }
        if (exceeded) continue;
        const pdf = Pdf.write(pages);
        lastSize = pdf.size;
        if (target !== null && pdf.size > target) continue;
        if (!valid()) return;
        output = { blob: pdf, url: URL.createObjectURL(pdf), copies };
        save.href = output.url;
        const summary =
          label(pages.length) +
          (pages.length < rows.length ? " из " + rows.length + " фото" : "") +
          " · " +
          pdf.size.toLocaleString("ru-RU") +
          " байт";
        $("#size").textContent = summary;
        $("#size").dataset.bytes = String(pdf.size);
        if (target !== null) {
          $("#limit-result").textContent = "Лимит соблюдён · до " + target.toLocaleString("ru-RU") + " байт. " +
            (attempt ? "Качество JPEG снижено." : "Обычное качество сохранено.");
          $("#limit-result").hidden = $("#readability").hidden = $("#review").hidden = false;
        }
        const warning = compatibilityWarning(pdf.size);
        $("#compatibility").textContent = warning;
        $("#compatibility").hidden = !warning;
        $("#result").hidden = false;
        announce("Документ готов. " + summary + ". " + $("#limit-result").textContent + " " + warning);
        return;
      }
      if (valid()) problem("Не удалось уложиться в лимит при выбранной нижней границе качества JPEG. " +
        (lastSize === undefined ? "Превышено ограничение объёма изображений 64 МиБ. " :
          "Последняя попытка: " + lastSize.toLocaleString("ru-RU") + " байт. ") +
        "Увеличьте лимит или очистите поле и соберите PDF снова. Список сохранён.");
    } catch (e) {
      if (valid()) problem((e as Error).message || "Не удалось собрать PDF. Выберите меньше фото.");
    } finally {
      finish(job);
      if (!job.cancelled && output) (target === null ? save : $("#review")).focus({ preventScroll: true });
    }
  }
  refresh();
  const { openPreview, clearPreview, drawPreview } = installPreview(
    root,
    rows,
    box,
    sheet,
    () => output?.copies,
    () => life.signal,
  );
  $("#review").onclick = () => {
    const first = output?.copies.keys().next().value;
    if (first) openPreview(first);
  };
  let pending: Row[] = [];
  const acceptFiles: Receiver = async (input, signal) => {
    if (input.to !== "photo-pdf") return "invalid";
    if (rows.length) {
      const dialog = document.createElement("dialog");
      dialog.innerHTML =
        '<form method="dialog"><h2>В PDF уже есть страницы</h2><p></p><button value="cancel" autofocus>Отмена</button> <button value="append">Добавить в конец</button></form>';
      dialog.querySelector("p")!.textContent =
        "Добавить ещё " + input.images.length + "? Текущий PDF понадобится собрать заново.";
      document.body.append(dialog);
      const close = () => dialog.close();
      signal.addEventListener("abort", close, { once: true });
      try {
        dialog.showModal();
        await new Promise<void>((resolve) => (dialog.onclose = () => resolve()));
        if (signal.aborted || dialog.returnValue !== "append") return "cancelled";
      } finally {
        signal.removeEventListener("abort", close);
        dialog.remove();
      }
    }
    if (signal.aborted) return "stale";
    // Странице нужна только выбранная версия. Ссылка на её исходник остаётся в сжатии.
    pending = input.images.map((ref) => ({
      file: asFile(ref),
      li: document.createElement("li"),
      turns: 0,
      state: "waiting",
    }));
    return "accepted";
  };
  function activate(host: HTMLElement) {
    life = new AbortController();
    host.replaceChildren(root);
    for (const row of rows) if (row.source) thumbnails.observe(row.li);
    bindInputs(root, receive, life.signal);
    window.addEventListener("resize", drawPreview, { signal: life.signal });
    $(".fox").hidden = !prefs.value.fox;
    if (pending.length) {
      const batch = pending;
      pending = [];
      rows.push(...batch);
      void prepare(batch);
      return;
    }
    if (output) {
      output.url = URL.createObjectURL(output.blob);
      save.href = output.url;
    }
    refresh();
  }
  function suspend() {
    life.abort();
    thumbnails.disconnect();
    for (const row of rows) release(row.source?.canvas);
    if (task) {
      task.cancelled = true;
      task = null;
    }
    for (const dialog of root.querySelectorAll("dialog")) if (dialog.open) dialog.close();
    clearPreview();
    save.removeAttribute("href");
    if (output?.url) {
      URL.revokeObjectURL(output.url);
      output.url = "";
    }
    root.remove();
    refreshShare();
  }
  return {
    activate,
    suspend,
    receive: acceptFiles,
    dispose() {
      suspend();
      for (const row of rows) release(row.source?.canvas);
      rows.length = 0;
      output = null;
    },
  };
}
