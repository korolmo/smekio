import type { Receiver } from "../../app/transfer";
import { send, forgetPhoto } from "../../app/shell";
import { original, asFile, type ImageRef } from "../../app/session";
import { summary, compressRow, compressedCopy, type Row } from "./batch";
import { create as zip } from "../../files/zip";
import template from "./view.html?raw";
import "../../app/media.css";
import "../../app/photo-workflow.css";
import "./style.css";
import sample from "../../assets/lighthouse.png";
import { prefs } from "../../app/preferences";
import { run as job } from "../../app/jobs";
import { bindInputs } from "../../app/inputs";
import { Codec, type Source, type Options, type Result } from "./codec";
import { matchingPreview, type PhotoDraft } from "../../app/photo-task";
export function createCompression(seriesOnly = false) {
  const root = document.createElement("div");
  root.className = "compression";
  root.innerHTML = '<div class="wrap">' + template + "</div>";
  if (seriesOnly) {
    root.querySelector("h1")!.textContent = "Серия и ZIP";
    root.querySelector<HTMLElement>("#demo")!.hidden = true;
  }
  function $(s: "#copy" | "#original"): HTMLImageElement;
  function $(s: "#save" | "#batchZip"): HTMLAnchorElement;
  function $(s: "#batchProgress"): HTMLProgressElement;
  function $(
    s: "#file" | "#accept" | "#custom" | "#split" | "#quality" | "#color",
  ): HTMLInputElement;
  function $(s: "#format" | "#pngMode"): HTMLSelectElement;
  function $(s: "#options"): HTMLFieldSetElement;
  function $(s: string): HTMLButtonElement;
  function $(s: string): HTMLElement {
    return root.querySelector<HTMLElement>(s)!;
  }
  const show = (s: string, on: boolean) => ($(s).hidden = !on);
  const text = (s: string, value: string) => ($(s).textContent = value);
  const buttons = (s: string, key: string, val: string) =>
    root
      .querySelectorAll<HTMLElement>(s)
      .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset[key] === val)));
  const unit = (n: number) => n.toLocaleString("ru-RU");
  const size = (n: number) =>
    n < 1000
      ? unit(n) + " Б"
      : n < 1000000
        ? unit(n / 1000) + " КБ"
        : unit(Math.ceil(n / 1000) / 1000) + " МБ";
  const kindName = (k: string) => (k === "jpeg" ? "JPG" : k.toUpperCase());
  let src: (Source & { url: string }) | null = null,
    result: (Result & { ref: ImageRef; kind: string; url: string }) | null = null;
  let linkedDimensions: Options["dimensions"];
  let mode = "limit",
    preset = "500",
    generation = 0,
    busy = false,
    target = 0,
    zoom = false,
    life = new AbortController();
  function release(source: Source) {
    source.canvas.width = source.canvas.height = 0;
  }
  function opts() {
    const limit = Number(preset === "custom" ? $("#custom").value : preset) * 1000;
    const kind = $("#format").value || src?.kind || "jpeg";
    return {
      kind,
      limit,
      mode,
      quality: Number($("#quality").value) / 100,
      color: $("#color").value,
      scale: 1,
      low: false,
      lossy: kind === "png" && $("#pngMode").value === "max",
      dimensions: linkedDimensions,
    };
  }
  function notice(title: string, msg: string) {
    text("#status", title);
    text("#hint", msg);
  }
  function fail(msg: string) {
    show(".fox", false);
    show("#error", true);
    text("#error", msg);
  }
  function revoke() {
    $("#copy").removeAttribute("src");
    $("#save").removeAttribute("href");
    if (result?.url) URL.revokeObjectURL(result.url);
    result = null;
    ["#result", "#metrics", "#copy", "#slider", "#comparison", "#alternatives"].forEach((s) =>
      show(s, false),
    );
    show("#apply", true);
    if (src)
      text(
        "#sourceNote",
        src.alpha
          ? "Проверьте прозрачные участки на снимке."
          : "Оригинал остаётся в памяти вкладки.",
      );
  }
  function active(value: boolean) {
    show(".fox", !value && prefs.value.fox);
    busy = value;
    $("#options").disabled = value;
    show("#cancel", value);
    show("#apply", !value && !result);
    $("#choose").disabled = value;
    $("#demo").disabled = value;
  }
  function refresh() {
    if (rows.length) {
      batchRefresh();
      return;
    }
    revoke();
    show("#error", false);
    const { kind, limit, lossy } = opts(),
      png = kind === "png";
    const matte = !!src?.alpha && kind === "jpeg";
    const invalid =
      mode === "limit" && (!Number.isInteger(limit / 1000) || limit < 1000 || limit > 1e9);
    show("#limits", mode === "limit");
    show("#auto", mode === "auto");
    show("#qualityBox", mode === "manual" && !png);
    show("#png", png);
    const converting = png && $("#pngMode").value === "convert";
    show("#convertFormat", converting);
    show("#matte", matte);
    $("#frame").style.backgroundColor = matte ? $("#color").value : "transparent";
    $("#frame").classList.toggle("checker", !matte);
    text(
      "#pngNote",
      converting
        ? "WebP поддерживает прозрачность. Для JPG выберите фон."
        : lossy
          ? "Сократим число оттенков. Проверьте цвета на копии. Прозрачность останется."
          : "Сохраним цвета и прозрачность. Вес может остаться прежним.",
    );
    text("#q", $("#quality").value + "%");
    $("#apply").disabled =
      busy || !src || invalid || converting || (matte && !$("#accept").checked);
    if (converting) notice("Выберите формат копии", "Для возврата выберите «Без потерь».");
    else if (invalid) notice("Проверьте лимит", "Введите целое число от 1 до 1 000 000 КБ.");
    else if (!src) notice("Выберите фотографию", "Лимит можно задать до выбора файла.");
    else if (matte && !$("#accept").checked)
      notice("Подтвердите замену фона", "У JPG нет прозрачности.");
    else
      notice(
        mode === "limit"
          ? "Цель — до " + size(limit)
          : mode === "auto"
            ? "Автоматическое сжатие"
            : "Ваши настройки",
        "Формат копии — " + kindName(kind) + ". " +
        (linkedDimensions ? `Размер ${linkedDimensions.w} × ${linkedDimensions.h} px. ` : "") +
        "Оригинал останется на устройстве.",
      );
  }
  function clear() {
    generation++;
    active(false);
    revoke();
    $("#original").removeAttribute("src");
    if (src) {
      release(src);
      URL.revokeObjectURL(src.url);
    }
    src = null;
    linkedDimensions = undefined;
    $("#file").value = "";
    $("#accept").checked = false;
    show("#start", true);
    show("#loaded", false);
    zoom = false;
    fit();
    refresh();
  }
  function fit() {
    $("#view").classList.toggle("zoom", zoom);
    text("#zoom", zoom ? "Вписать" : "100%");
    if (!src) return;
    const w = src.w,
      h = src.h;
    const box = $("#view");
    const scale = zoom ? 1 : Math.min(box.clientWidth / w, box.clientHeight / h);
    $("#frame").style.width = Math.max(1, w * scale) + "px";
    $("#frame").style.height = Math.max(1, h * scale) + "px";
  }
  // Updating the frame can change the view's scrollbars. Do it outside the observer cycle.
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  });
  $("#zoom").onclick = () => {
    zoom = !zoom;
    fit();
  };
  function split(value: string | number) {
    $("#split").value = String(value);
    $("#frame").style.setProperty("--pos", value + "%");
    buttons("[data-pos]", "pos", String(value));
  }
  $("#split").oninput = () => split($("#split").value);
  root
    .querySelectorAll<HTMLButtonElement>("[data-pos]")
    .forEach((b) => (b.onclick = () => split(b.dataset.pos!)));
  async function load(file: File, draft?: PhotoDraft) {
    if (!file || busy) return;
    const ticket = ++generation;
    active(true);
    show("#error", false);
    notice("Открываем фото…", "Проверяем формат и размеры.");
    try {
      const next = await job(() => Codec.read(file, () => ticket === generation), life.signal);
      if (ticket !== generation) {
        release(next);
        return;
      }
      release(next);
      const url = URL.createObjectURL(file);
      if (src) URL.revokeObjectURL(src.url);
      src = { ...next, url };
      linkedDimensions = draft ? { w: draft.w, h: draft.h, frame: draft.frame } : undefined;
      if (draft) {
        $("#format").value = draft.kind;
        $("#pngMode").value = "lossless";
        if (draft.kb !== undefined) setSearchLimit(draft.kb);
      }
      zoom = false;
      $("#accept").checked = false;
      text("#name", file.name);
      text(
        "#meta",
        kindName(src.kind) + " · " + src.w + " × " + src.h + " px · " + size(file.size),
      );
      text(
        "#sourceNote",
        src.alpha
          ? "Фон в клетку обозначает прозрачность."
          : "Оригинал доступен до закрытия страницы или удаления снимка.",
      );
      $("#original").src = src.url;
      show("#start", false);
      show("#loaded", true);
      active(false);
      refresh();
      fit();
    } catch (e) {
      if (ticket === generation) {
        active(false);
        refresh();
        fail((e as Error).message);
      }
    }
  }
  function receive(files: File[]) {
    if (!files.length || busy || running) return;
    if (!src && (seriesOnly || files.length > 1 || rows.length)) {
      rows.push(
        ...files.map((file): Row => ({
          input: original(file),
          state: "waiting",
          detail: "Ожидает обработки",
          selected: true,
        })),
      );
      show("#batch", true);
      show("#start", false);
      refresh();
      $("#batchApply").focus();
      return;
    }
    if (src) {
      fail("Сначала сохраните нужную копию и уберите открытое фото.");
      return;
    }
    load(files[0]);
  }
  $("#choose").onclick = () => $("#file").click();
  $("#file").onchange = () => {
    receive(Array.from($("#file").files ?? []));
    $("#file").value = "";
  };
  $("#demo").onclick = async () => {
    const ticket = ++generation;
    try {
      const img = new Image();
      img.src = sample;
      const jpeg = await job(async (signal) => {
        await img.decode();
        signal.throwIfAborted();
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        try {
          c.getContext("2d")!.drawImage(img, 0, 0);
          return await Codec.encode(c, "image/jpeg", 1);
        } finally {
          c.width = c.height = 0;
        }
      }, life.signal);
      if (ticket === generation && !src) load(new File([jpeg], "Маяк.jpg", { type: "image/jpeg" }));
    } catch {
      if (generation === ticket) fail("Не удалось открыть пример. Выберите своё фото.");
    }
  };
  $("#clear").onclick = () => {
    if (src) forgetPhoto(src.file);
    clear();
    $("#choose").focus();
  };
  $("#cancel").onclick = () => {
    generation++;
    active(false);
    refresh();
    notice("Обработка отменена", "Параметры сохранены.");
  };
  root.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach(
    (b) =>
      (b.onclick = () => {
        mode = b.dataset.mode!;
        buttons("[data-mode]", "mode", mode);
        refresh();
      }),
  );
  function setLimit(value: string) {
    preset = value;
    buttons("[data-limit]", "limit", value);
    show("#customBox", preset === "custom");
    refresh();
  }
  root.querySelectorAll<HTMLButtonElement>("[data-limit]").forEach(
    (b) =>
      (b.onclick = () => {
        setLimit(b.dataset.limit!);
        if (preset === "custom") $("#custom").focus();
      }),
  );
  $("#options").oninput = (e) => {
    if (!(e.target instanceof HTMLElement)) return;
    if (e.target.id === "format" || e.target.id === "color") $("#accept").checked = false;
    if (e.target.id === "format") $("#pngMode").value = "lossless";
    refresh();
  };
  for (const [id, kind] of [
    ["#toJpeg", "jpeg"],
    ["#toWebp", "webp"],
  ]) {
    $(id).onclick = () => {
      $("#format").value = kind;
      $("#pngMode").value = "lossless";
      $("#accept").checked = false;
      refresh();
      $("#format").focus();
    };
  }
  $("#undo").onclick = () => {
    $("#format").value = "";
    $("#pngMode").value = "lossless";
    $("#accept").checked = false;
    refresh();
    $("#format").focus();
  };
  function render(r: Result, opt: Options, met: boolean) {
    if (!src) return;
    result = {
      ...r,
      ref: compressedCopy(original(src.file), r.blob, opt.kind),
      kind: opt.kind,
      url: URL.createObjectURL(r.blob),
    };
    const n = r.blob.size,
      orig = src.file.size;
    $("#copy").src = result.url;
    $("#save").href = result.url;
    $("#save").download = result.ref.name;
    text("#before", size(orig));
    text("#after", size(n));
    $("#after").dataset.bytes = String(n);
    $("#after").title = unit(n) + " байт";
    text(
      "#savings",
      n === orig
        ? "Без изменений"
        : (n < orig ? "−" : "+") + unit(Math.round((Math.abs(n - orig) * 1000) / orig) / 10) + "%",
    );
    ["#metrics", "#copy", "#slider", "#comparison"].forEach((s) => show(s, true));
    split(50);
    show("#apply", false);
    show("#alternatives", !met);
    show("#result", met);
    const dimensions = r.w + " × " + r.h + " px";
    const formatted = kindName(opt.kind) + " · " + dimensions + " · " + unit(n) + " байт";
    if (met) {
      notice(
        r.original
          ? opt.mode === "limit"
            ? "Уже подходит"
            : "Оригинал компактнее"
          : n > orig
            ? "Копия стала больше"
            : "Копия готова",
        formatted,
      );
      show("#share", !!navigator.share && !!navigator.canShare?.({ files: [shareFile()] }));
    } else {
      target = Math.ceil(n / 1000);
      notice(
        "Лимит превышен",
        formatted + ". Превышение на " + unit(n - opt.limit) + " байт. Выберите, что изменить.",
      );
      show("#lower", opt.kind === "png" ? !opt.lossy : !opt.low);
      text("#lower", opt.kind === "png" ? "Сократить число оттенков" : "Снизить качество");
      show("#smaller", r.w > 1 || r.h > 1);
      text(
        "#smaller",
        "Уменьшить до " +
          Math.max(1, Math.round(r.w / 2)) +
          " × " +
          Math.max(1, Math.round(r.h / 2)) +
          " px",
      );
      text("#higher", "Повысить лимит до " + unit(target) + " КБ");
    }
    text(
      "#sourceNote",
      r.original
        ? "Вы получите точную копию исходного файла."
        : r.w !== src.w
          ? "Размер изменён. Копия показана в границах исходного кадра."
          : "Сравните детали до сохранения. Оригинал не изменён.",
    );
  }
  function shareFile() {
    return asFile(result!.ref);
  }
  let attempt: Options;
  async function run(opt: Options) {
    if (!src || busy || $("#apply").disabled) return;
    const ticket = ++generation;
    attempt = opt;
    revoke();
    active(true);
    show("#error", false);
    notice("Проверяем вес копии…", "Обработка на этом устройстве.");
    try {
      const source = src;
      const r = await job(async () => {
        if (
          !source.canvas.width &&
          !(opt.mode === "limit" && !opt.dimensions && source.kind === opt.kind && source.file.size <= opt.limit)
        ) {
          const decoded = await Codec.read(source.file, () => ticket === generation);
          if (ticket !== generation) {
            release(decoded);
            throw Error("Отменено");
          }
          source.canvas = decoded.canvas;
        }
        try {
          return await Codec.compress(source, opt, () => ticket === generation);
        } finally {
          release(source);
        }
      }, life.signal);
      if (ticket !== generation) return;
      active(false);
      render(r, opt, opt.mode !== "limit" || Codec.fits(r.blob, opt.limit));
    } catch (e) {
      if (ticket === generation) {
        active(false);
        refresh();
        fail((e as Error).message);
      }
    }
  }
  $("#apply").onclick = () => run(opts());
  $("#smaller").onclick = () => run({ ...attempt, scale: attempt.scale / 2 });
  $("#lower").onclick = () => {
    if (attempt.kind === "png") {
      $("#pngMode").value = "max";
      refresh();
    }
    run({ ...attempt, low: true, lossy: attempt.kind === "png" });
  };
  $("#higher").onclick = () => {
    $("#custom").value = String(target);
    setLimit("custom");
    run({ ...attempt, limit: target * 1000 });
  };
  $("#share").onclick = async () => {
    try {
      await navigator.share({ files: [shareFile()] });
    } catch (e) {
      if ((e as Error).name !== "AbortError") fail("Сохраните копию и отправьте её из галереи.");
    }
  };

  for (const to of ["measure", "resize", "hide"] as const) {
    const action = $(to === "measure" ? "#continue" : "#" + to);
    action.onclick = () => {
      if (!result) return;
      action.focus();
      void send({ to, image: result.ref }, life.signal);
    };
  }
  const rows: Row[] = [];
  const views = new Map<Row, ReturnType<typeof item>>();
  let running = false,
    cancelled = false,
    revision = 0,
    archive: Blob | undefined,
    archiveUrl = "";
  function button(label: string, action: () => void) {
    const b = document.createElement("button");
    b.className = "soft";
    b.textContent = label;
    b.onclick = action;
    return b;
  }
  function item(row: Row) {
    const li = document.createElement("li"),
      name = document.createElement("b"),
      detail = document.createElement("p"),
      info = document.createElement("p"),
      details = document.createElement("details"),
      preview = document.createElement("img");
    name.textContent = row.input.name;
    details.innerHTML = "<summary>Подробнее</summary>";
    details.append(info, preview);
    const actions = document.createElement("div");
    actions.className = "batchRowActions";
    const save = document.createElement("a");
    save.className = "soft";
    save.textContent = "Скачать";
    const retry = button("Повторить", () => processRows([row])),
      remove = button("Удалить", () => removeRow(row));
    for (const b of [save, retry, remove])
      b.setAttribute("aria-label", b.textContent + " " + row.input.name);
    function transfer(to: "measure" | "resize" | "hide", title: string) {
      const action = button(title, () => {
        if (running || !row.output) return;
        action.focus();
        void send({ to, image: row.output.ref }, life.signal);
      });
      action.setAttribute("aria-label", title + " " + row.input.name);
      return action;
    }
    const measure = transfer("measure", "Нанести размеры");
    const resize = transfer("resize", "Изменить размер и формат");
    const hide = transfer("hide", "Скрыть данные");
    const selected = document.createElement("input"),
      label = document.createElement("label");
    selected.type = "checkbox";
    selected.setAttribute("aria-label", "В PDF " + row.input.name);
    selected.onchange = () => {
      row.selected = selected.checked;
      paint();
    };
    label.append(selected, "В PDF");
    actions.append(label, save, measure, resize, hide, retry, remove);
    li.append(name, detail, details, actions);
    $("#batchList").append(li);
    let url = "",
      blob: Blob | undefined;
    function release() {
      preview.removeAttribute("src");
      save.removeAttribute("href");
      if (url) URL.revokeObjectURL(url);
      url = "";
      blob = undefined;
    }
    function display() {
      preview.hidden = !url || !details.open;
      if (preview.hidden) preview.removeAttribute("src");
      else preview.src = url;
    }
    details.ontoggle = display;
    function update() {
      const output = row.output;
      li.dataset.state = row.state;
      detail.textContent = row.detail;
      info.textContent =
        "Исходник · " +
        unit(row.input.blob.size) +
        " байт" +
        (output ? " → " + output.w + " × " + output.h + " px" : "");
      retry.hidden = row.state !== "error" && row.state !== "cancelled";
      retry.disabled = running || !batchSettingsValid();
      remove.disabled = running && row.state === "working";
      label.hidden = save.hidden = measure.hidden = resize.hidden = hide.hidden = !output;
      selected.checked = row.selected;
      selected.disabled = running;
      measure.disabled = resize.disabled = hide.disabled = running;
      const next = output?.blob ?? (row.matte ? row.input.blob : undefined);
      if (next !== blob) {
        release();
        blob = next;
        if (blob) url = URL.createObjectURL(blob);
      }
      preview.style.backgroundColor = row.matte || "transparent";
      if (output) {
        save.href = url;
        save.download = output.ref.name;
      }
      display();
    }
    return { li, remove, release, update };
  }
  function paint() {
    $("#batchPdf").disabled = running || !rows.some((r) => r.output && r.selected);
    const { ready, retry, finished } = summary(rows.map((r) => r.state));
    text(
      "#batchSummary",
      ready +
        " из " +
        rows.length +
        " готовы · " +
        finished +
        " обработано" +
        (retry ? " · Проблемы: " + retry : ""),
    );
    $("#batchProgress").max = Math.max(1, rows.length);
    $("#batchProgress").value = finished;
    show("#batchRetry", !!retry && !running);
    text("#batchRetry", "Повторить " + retry);
    $("#batchApply").disabled = running || !batchSettingsValid();
    $("#batchAdd").disabled = $("#batchClear").disabled = running;
    show("#batchCancel", running && !cancelled);
    for (const row of rows) {
      if (!views.has(row)) views.set(row, item(row));
      views.get(row)!.update();
    }
  }
  function releaseArchive() {
    $("#batchZip").removeAttribute("href");
    if (archiveUrl) URL.revokeObjectURL(archiveUrl);
    archiveUrl = "";
  }
  function invalidate() {
    revision++;
    releaseArchive();
    archive = undefined;
    show("#batchZip", false);
    $("#batchApply").className = "main";
    text("#batchArchiveSize", "");
  }
  function showArchive() {
    if (!archive) return;
    archiveUrl = URL.createObjectURL(archive);
    $("#batchZip").href = archiveUrl;
    text("#batchArchiveSize", "Размер ZIP: " + unit(archive.size) + " байт");
    text("#batchZip", "Скачать " + rows.filter((r) => r.output).length + " фото одним архивом ↓");
    show("#batchZip", true);
    $("#batchApply").className = "soft";
  }
  async function makeArchive() {
    invalidate();
    const ticket = revision,
      ready = rows.flatMap((r) => (r.output ? [r.output.ref] : []));
    if (!ready.length) return;
    text("#batchArchiveSize", "Готовим ZIP…");
    try {
      const result = await job(() => zip(ready, () => revision === ticket), life.signal);
      if (ticket === revision) {
        archive = result;
        showArchive();
      }
    } catch (e) {
      if (ticket === revision) text("#batchArchiveSize", (e as Error).message);
    }
  }
  function resetBatch() {
    invalidate();
    for (const view of views.values()) view.release();
    views.clear();
    rows.length = 0;
    $("#batchList").replaceChildren();
    show("#batch", false);
    show("#batchActions", false);
    clear();
    $("#choose").focus();
  }
  function removeRow(row: Row) {
    const i = rows.indexOf(row);
    if (i < 0 || row.state === "working") return;
    const view = views.get(row)!;
    view.release();
    view.li.remove();
    views.delete(row);
    rows.splice(i, 1);
    if (!rows.length) return resetBatch();
    paint();
    if (!running) void makeArchive();
    views.get(rows[Math.min(i, rows.length - 1)])?.remove.focus();
  }
  function batchSettingsValid() {
    const opt = opts();
    return (
      !(
        mode === "limit" &&
        (!Number.isInteger(opt.limit / 1000) || opt.limit < 1000 || opt.limit > 1e9)
      ) && $("#pngMode").value !== "convert"
    );
  }
  function batchRefresh() {
    const kind = $("#format").value;
    show("#apply", false);
    show("#result", false);
    show("#alternatives", false);
    show("#batchActions", true);
    show("#error", false);
    show("#limits", mode === "limit");
    show("#auto", mode === "auto");
    show("#qualityBox", mode === "manual" && kind !== "png");
    show("#png", !kind || kind === "png");
    show("#matte", kind === "jpeg");
    show("#convertFormat", $("#pngMode").value === "convert");
    text("#q", $("#quality").value + "%");
    text(
      "#pngNote",
      $("#pngMode").value === "max"
        ? "Цвета PNG могут измениться. Проверьте копии в подробностях. Прозрачность сохранится."
        : "Для PNG выбирайте сохранение цветов или максимальное сжатие.",
    );
    notice(
      running ? "Обрабатываем серию…" : "Настройки серии",
      "Лимит проверяется отдельно для каждого фото.",
    );
    paint();
  }

  function cancelBatch() {
    cancelled = true;
    generation++;
    for (const row of rows)
      if (row.state === "working" || row.state === "waiting") {
        row.state = "cancelled";
        row.detail = "Обработка отменена";
      }
    running = false;
    $("#options").disabled = false;
    paint();
    notice("Обработка отменена", "Готовые копии сохранятся.");
  }
  async function processRows(selected: Row[]) {
    if (running || !batchSettingsValid() || !selected.length) return;
    const settings = { ...opts(), lossy: $("#pngMode").value === "max" },
      format = $("#format").value,
      accepted = $("#accept").checked;
    const ticket = ++generation,
      valid = () => ticket === generation;
    running = true;
    cancelled = false;
    $("#options").disabled = true;
    invalidate();
    for (const row of selected)
      Object.assign(row, {
        output: undefined,
        matte: undefined,
        state: "waiting",
        detail: "Ожидает обработки",
      });
    batchRefresh();
    for (const row of selected) {
      if (!valid()) return;
      if (!rows.includes(row)) continue;
      row.state = "working";
      row.detail = "Обрабатываем…";
      paint();
      try {
        const output = await job(
          () => compressRow(row, settings, format, accepted, valid),
          life.signal,
        );
        if (!valid() || !output) return;
        row.output = output;
        row.state = "ready";
        row.detail =
          (output.original ? "Уже подходит" : "Готово") + " · " + unit(output.blob.size) + " байт";
      } catch (e) {
        if (!valid()) return;
        row.state = "error";
        row.detail = (e as Error).message;
      }
    }
    running = false;
    $("#options").disabled = false;
    batchRefresh();
    notice("Обработка завершена", "Готовые копии доступны для скачивания.");
    void makeArchive();
  }
  $("#batchApply").onclick = () => processRows(rows.slice());
  $("#batchRetry").onclick = () =>
    processRows(rows.filter((r) => r.state === "error" || r.state === "cancelled"));
  $("#batchCancel").onclick = () => {
    cancelBatch();
    void makeArchive();
  };
  $("#batchAdd").onclick = () => $("#file").click();
  $("#batchClear").onclick = resetBatch;
  refresh();
  const selection = root.querySelector<HTMLDialogElement>("#selection")!;
  function selectPdf() {
    const images = rows.length
      ? rows.flatMap((row) => (row.selected && row.output ? [row.output.ref] : []))
      : result
        ? [result.ref]
        : [];
    const [first, ...rest] = images;
    if (!first || running) return;
    const list = rows.length
      ? rows.map(
          (r, i) =>
            i +
            1 +
            ". " +
            r.input.name +
            " — " +
            (!r.output ? r.detail : r.selected ? "готовая копия" : "не выбрано"),
        )
      : [first.name];
    text(
      "#selection-info",
      images.length +
        " из " +
        list.length +
        ". Лимит фото не ограничивает вес PDF.\n" +
        list.join("\n"),
    );
    $("#send-pdf").onclick = () => {
      if (!selection.open) return;
      selection.close();
      (rows.length ? $("#batchPdf") : $("#singlePdf")).focus();
      void send({ to: "photo-pdf", images: [first, ...rest] }, life.signal);
    };
    selection.showModal();
  }
  $("#singlePdf").onclick = $("#batchPdf").onclick = selectPdf;
  $("#cancel-pdf").onclick = () => selection.close();
  selection.onclose = () => {
    if (!selection.open) {
      $("#send-pdf").onclick = null;
      text("#selection-info", "");
    }
  };
  let incoming: File | undefined;
  const acceptMarked: Receiver = async (input, signal) => {
    if (input.to !== "compress" || signal.aborted) return "invalid";
    if (src || rows.length || busy)
      return confirm("Сжатие уже занято. Вернуться к прежним результатам без замены?")
        ? "accepted"
        : "cancelled";
    incoming = asFile(input.image);
    return "accepted";
  };
  function activate(host: HTMLElement) {
    life = new AbortController();
    host.replaceChildren(root);
    bindInputs(root, receive, life.signal);
    show(".fox", prefs.value.fox);
    if (rows.length) {
      paint();
      if (archive) showArchive();
      else if (rows.some((r) => r.output)) void makeArchive();
    }
    if (incoming) {
      const file = incoming;
      incoming = undefined;
      void load(file);
    }
    observer.observe($("#view"));
    if (src) {
      src.url = URL.createObjectURL(src.file);
      $("#original").src = src.url;
      fit();
    }
    if (result) {
      result.url = URL.createObjectURL(result.blob);
      $("#copy").src = result.url;
      $("#save").href = result.url;
    }
  }
  function suspend() {
    if (selection.open) selection.close();
    if (running) cancelBatch();
    revision++;
    releaseArchive();
    for (const v of views.values()) v.release();
    generation++;
    life.abort();
    observer.disconnect();
    cancelAnimationFrame(frame);
    if (busy) {
      active(false);
      refresh();
    }
    $("#original").removeAttribute("src");
    $("#copy").removeAttribute("src");
    $("#save").removeAttribute("href");
    if (src) {
      URL.revokeObjectURL(src.url);
      src.url = "";
      release(src);
    }
    if (result) {
      URL.revokeObjectURL(result.url);
      result.url = "";
    }
    root.remove();
  }
  function setSearchLimit(kb: number) {
    mode = "limit";
    buttons("[data-mode]", "mode", mode);
    if ([200, 500, 1000].includes(kb)) setLimit(String(kb));
    else {
      $("#custom").value = String(kb);
      setLimit("custom");
    }
  }
  return {
    activate,
    suspend,
    photoTask: {
      current() {
        if (!src) return;
        const opt = opts();
        const matte = src.alpha && opt.kind === "jpeg" ? opt.color : undefined;
        return { file: src.file, kind: opt.kind, w: result?.w ?? linkedDimensions?.w ?? src.w,
          h: result?.h ?? linkedDimensions?.h ?? src.h, kb: mode === "limit" ? opt.limit / 1000 : undefined,
          frame: linkedDimensions?.frame, matte, matteConfirmed: !!matte && $("#accept").checked,
          preview: result && !$("#result").hidden ? { blob: result.blob, w: result.w, h: result.h, kind: result.kind,
            matte: src.alpha && result.kind === "jpeg" ? opt.color : undefined } : undefined };
      },
      isSeries: () => seriesOnly || rows.length > 0,
      discard: clear,
      async adopt(draft: PhotoDraft) {
        if (rows.length || seriesOnly) return;
        if (src?.file !== draft.file) await load(draft.file, draft);
        else {
          linkedDimensions = { w: draft.w, h: draft.h, frame: draft.frame };
          if ($("#format").value !== draft.kind) {
            $("#format").value = draft.kind;
            $("#pngMode").value = "lossless";
            $("#accept").checked = false;
          }
          if (draft.kb !== undefined) setSearchLimit(draft.kb);
          else refresh();
        }
        if (src?.file !== draft.file || !root.isConnected || life.signal.aborted) return;
        if (src.alpha && draft.kind === "jpeg") {
          if (draft.matte) $("#color").value = draft.matte;
          $("#accept").checked = !!draft.matteConfirmed && draft.matte === $("#color").value;
          refresh();
        }
        const opt = opts();
        const preview = matchingPreview(draft, draft.w, draft.h, opt.kind, opt.mode === "limit" ? opt.limit : undefined);
        if (preview && !(src.alpha && opt.kind === "jpeg" && (!$("#accept").checked || preview.matte !== opt.color))) {
          render({ ...preview, original: preview.blob === src.file }, opt, true);
        }
      },
    },
    setSearchLimit,
    receive: acceptMarked,
    dispose() {
      suspend();
      rows.length = 0;
      views.clear();
      archive = undefined;
      src = result = null;
    },
  };
}
