import { send } from "../../app/shell";
import { derive, original } from "../../app/session";
import type { Receiver, Outcome } from "../../app/transfer";
import { asFile } from "../../app/session";
import { run } from "../../app/jobs";
import "../../editor.css";
import { installFurniture } from "../../furniture-ui";
import { prepare, type ExportMime } from "../../export";
import { shareFile } from "../../share";
import { bindGestures } from "../../gestures";

import {
  addDimension,
  addCallout,
  createDocument,
  replaceMark,
  removeMark,
  type Point,
  type Mark,
} from "../../document";
import { commit, redo, undo, startHistory, type History } from "../../history";
import { parseLength, numberText, type Unit } from "../../measure";
import { openPhoto } from "../../photo";
import { capture } from "../../camera";
import { geometry, toPhoto, toScreen, centerAt, clampPan, type View } from "../../view";
import { drawScene, drawMark, handle, labelOf, labelLayout } from "../../draw";

import template from "./view.html?raw";
export function createMeasureScreen() {
  const root = document.createElement("div");
  root.className = "editor";
  root.innerHTML = template;
  let active = false;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector("#" + id) as T;
  const canvas = $<HTMLCanvasElement>("photo"),
    ctx = canvas.getContext("2d")!,
    file = $<HTMLInputElement>("file"),
    value = $<HTMLInputElement>("value"),
    form = $<HTMLFormElement>("editor");
  let photo: ImageBitmap | null = null,
    history: History | null = null,
    view: View = { W: 1, H: 1, C: 1, D: 1, zoom: 1, pan: [0, 0] },
    tool: "dimension" | "callout" | "pan" = "dimension",
    unit: Unit = "см",
    selected: string | null = null,
    points: Point[] = [];
  let draft: Mark | null = null,
    live: Mark | null = null,
    activeEnd: "a" | "b" = "a",
    request = 0,
    loading = new AbortController(),
    cameraAbort: AbortController | null = null,
    frame = 0;
  const current = () => history!.current;
  const chosen = () => history?.current.marks.find((m) => m.id === selected);
  function render() {
    if (!active) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!photo || !history) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const oldCenter = toPhoto(view.C / 2, view.D / 2, view, true)!;
      if (rect.width !== view.C || rect.height !== view.D) {
        view = { ...view, C: rect.width, D: rect.height };
        if (view.zoom === 1) view.pan = [0, 0];
        else view = centerAt(view, oldCenter, view.C / 2, view.D / 2);
      }
      const ratio = Math.min(devicePixelRatio, Math.sqrt(2e6 / (view.C * view.D)));
      const width = Math.max(1, Math.floor(view.C * ratio));
      const height = Math.max(1, Math.floor(view.D * ratio));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      ctx.setTransform(canvas.width / view.C, 0, 0, canvas.height / view.D, 0, 0);
      ctx.fillStyle = "#e6eaf1";
      ctx.fillRect(0, 0, view.C, view.D);
      const g = geometry(view);
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.scale(g.s, g.s);
      const doc = current(),
        editing = live ?? (selected ? draft : null);
      drawScene(
        ctx,
        photo,
        editing
          ? {
              ...doc,
              marks: doc.marks.map((m) => (m.id === editing.id ? editing : m)),
            }
          : doc,
        13 / g.s,
      );
      if (draft && !selected) drawMark(ctx, draft, doc.W, doc.H, 13 / g.s);
      ctx.restore();
      const mark = live ?? draft ?? chosen();
      for (const p of mark ? [mark.a, mark.b] : points) handle(ctx, toScreen(p, view));
      if (live) {
        const p = live[activeEnd],
          [x, y] = toScreen(p, view),
          size = 96,
          lx = Math.min(view.C - size - 4, Math.max(4, x - size / 2)),
          ly = y > size + 20 ? y - size - 20 : Math.min(view.D - size, y + 20);
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(lx, ly, size, size, 12);
        ctx.clip();
        ctx.fillStyle = "#fff";
        ctx.fillRect(lx, ly, size, size);
        const span = size / (g.s * 2.5);
        ctx.drawImage(
          photo,
          p.u * doc.W - span / 2,
          p.v * doc.H - span / 2,
          span,
          span,
          lx,
          ly,
          size,
          size,
        );
        ctx.restore();
        ctx.strokeStyle = "#283bb4";
        ctx.lineWidth = 2;
        ctx.strokeRect(lx, ly, size, size);
        ctx.beginPath();
        ctx.moveTo(lx + size / 2 - 9, ly + size / 2);
        ctx.lineTo(lx + size / 2 + 9, ly + size / 2);
        ctx.moveTo(lx + size / 2, ly + size / 2 - 9);
        ctx.lineTo(lx + size / 2, ly + size / 2 + 9);
        ctx.stroke();
      }
    });
  }
  function refresh() {
    const doc = history?.current;
    $("save").toggleAttribute("disabled", !doc || !form.hidden);
    const count = doc?.marks.length ?? 0;
    const suffix =
      count % 100 >= 11 && count % 100 <= 14
        ? "объектов"
        : count % 10 === 1
          ? "объект"
          : count % 10 >= 2 && count % 10 <= 4
            ? "объекта"
            : "объектов";
    $("count").textContent = `${count} ${suffix}`;
    $("undo").toggleAttribute("disabled", !history?.past.length);
    $("redo").toggleAttribute("disabled", !history?.future.length);
    $("selection").hidden = !chosen() || !form.hidden;
    $("keyboard-add").hidden = !doc || !form.hidden || tool === "pan";
    $("keyboard-add").textContent =
      tool === "callout" ? "Добавить стрелку с текстом" : "Добавить размер";
    $("hint").hidden = !doc;
    const isCallout = chosen()?.kind === "callout";
    $("end-a").textContent = isCallout ? "Наконечник" : "Точка A";
    $("end-b").textContent = isCallout ? "Подпись" : "Точка B";
    $("hint").textContent = !doc
      ? "Откройте фото, чтобы добавить размер."
      : !form.hidden
        ? draft?.kind === "callout"
          ? "Напишите пояснение к стрелке."
          : "Введите значение по рулетке."
        : tool === "pan"
          ? "Перемещайте фото или измените масштаб."
          : tool === "callout"
            ? points.length
              ? "Теперь укажите место для текста."
              : "Укажите место, куда направить стрелку, затем место для текста."
            : points.length
              ? "Отметьте конец измерения."
              : "Отметьте начало и конец измерения, затем введите число.";
    const list = $("marks");
    list.replaceChildren();
    for (const mark of doc?.marks ?? []) {
      const li = document.createElement("li"),
        button = document.createElement("button");
      button.className = "row";
      button.dataset.kind = mark.kind;
      button.textContent = labelOf(mark);
      button.setAttribute("aria-label", labelOf(mark));
      button.setAttribute("aria-pressed", String(mark.id === selected));
      button.onclick = () => {
        clearDraft();
        selected = mark.id;
        refresh();
        list
          .querySelector<HTMLButtonElement>('[aria-pressed="true"]')
          ?.focus({ preventScroll: true });
      };
      li.append(button);
      list.append(li);
    }
    render();
  }
  function clearDraft() {
    draft = null;
    points = [];
    form.hidden = true;
    value.value = "";
    $("error").textContent = "";
    value.removeAttribute("aria-invalid");
  }
  function openEditor(mark: Mark) {
    draft = mark;
    form.hidden = false;
    const dim = mark.kind === "dimension";
    $("field-label").textContent = dim ? "Длина по рулетке" : "Текст к стрелке";
    $("units").hidden = !dim;
    value.inputMode = dim ? "decimal" : "text";
    value.maxLength = dim ? 40 : 140;
    value.value = dim && selected ? numberText(mark.value) : !dim ? mark.text : "";
    if (dim) unit = mark.value.unit;
    syncUnit();
    refresh();
    value.focus({ preventScroll: true });
  }
  function syncUnit() {
    root
      .querySelectorAll<HTMLButtonElement>("[data-unit]")
      .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.unit === unit)));
  }
  function updateDraft() {
    if (!draft) return;
    try {
      draft =
        draft.kind === "dimension"
          ? { ...draft, value: parseLength(value.value, unit) }
          : { ...draft, text: value.value };
      render();
    } catch {}
  }
  value.addEventListener("input", updateDraft);
  function makeDraft(a: Point, b: Point) {
    if (a.u === b.u && a.v === b.v) {
      $("status").textContent = "Выберите две разные точки";
      return;
    }
    selected = null;
    openEditor(
      tool === "callout"
        ? { id: "draft", kind: "callout", a, b, text: "" }
        : { id: "draft", kind: "dimension", a, b, value: { ticks: 100, unit } },
    );
  }
  function apply(next: ReturnType<typeof current>) {
    history = commit(history!, next);
    clearDraft();
    refresh();
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!draft || !history) return;
    try {
      const m =
        draft.kind === "dimension"
          ? { ...draft, value: parseLength(value.value, unit) }
          : { ...draft, text: value.value.trim() };
      if (m.kind === "callout" && !m.text) throw new RangeError("Введите текст");
      if (!labelLayout(ctx, m, current().W, current().H).fits)
        throw new RangeError("Подпись не помещается на фото. Сократите текст");
      const next = selected
        ? replaceMark(current(), m)
        : m.kind === "dimension"
          ? addDimension(current(), m.a, m.b, m.value)
          : addCallout(current(), m.a, m.b, m.text);
      selected = next.marks.find((x) => x.id === selected)?.id ?? next.marks.at(-1)!.id;
      apply(next);
    } catch (error) {
      $("error").textContent = (error as Error).message;
      value.setAttribute("aria-invalid", "true");
    }
  };
  root.querySelectorAll<HTMLButtonElement>("[data-unit]").forEach(
    (b) =>
      (b.onclick = () => {
        const newUnit = b.dataset.unit as Unit;
        try {
          if (value.value)
            value.value = numberText({
              ...parseLength(value.value, unit),
              unit: newUnit,
            });
        } catch {}
        unit = newUnit;
        syncUnit();
        updateDraft();
      }),
  );
  $("cancel").onclick = () => {
    clearDraft();
    refresh();
  };
  $("edit").onclick = () => {
    const m = chosen();
    if (m) openEditor(m);
  };
  $("remove").onclick = () => {
    if (selected) {
      const next = removeMark(current(), selected);
      selected = null;
      apply(next);
    }
  };
  $("undo").onclick = () => {
    if (history) {
      clearDraft();
      history = undo(history);
      if (!chosen()) selected = null;
      refresh();
    }
  };
  $("redo").onclick = () => {
    if (history) {
      clearDraft();
      history = redo(history);
      refresh();
    }
  };
  for (const name of ["dimension", "callout", "pan"] as const)
    $(name).onclick = () => {
      tool = name;
      clearDraft();
      selected = null;
      for (const id of ["dimension", "callout", "pan"])
        $(id).setAttribute("aria-pressed", String(id === name));
      refresh();
    };
  $("keyboard-add").onclick = () => {
    if (tool === "callout") {
      makeDraft({ u: 0.65, v: 0.8 }, { u: 0.3, v: 0.65 });
    } else {
      const dimensions = current().marks.filter((m) => m.kind === "dimension");
      const rows = [0.45, 0.22, 0.92, 0.34, 0.8, 0.57, 0.68];
      const v =
        rows.find((row) => dimensions.every((m) => Math.abs(Math.min(m.a.v, m.b.v) - row) > 0.1)) ??
        rows[dimensions.length % rows.length];
      makeDraft({ u: 0.25, v }, { u: 0.75, v });
    }
  };
  for (const end of ["a", "b"] as const) {
    const button = $("end-" + end);
    button.onclick = () => {
      activeEnd = end;
      button.focus();
    };
    button.onkeydown = (e) => {
      const delta: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      if (!delta[e.key] || !chosen()) return;
      e.preventDefault();
      const m = chosen()!,
        p = m[end],
        d = delta[e.key],
        next = {
          u: Math.max(0, Math.min(1, p.u + (d[0] * (e.shiftKey ? 10 : 1)) / view.W)),
          v: Math.max(0, Math.min(1, p.v + (d[1] * (e.shiftKey ? 10 : 1)) / view.H)),
        };
      try {
        apply(replaceMark(current(), { ...m, [end]: next }));
      } catch {}
    };
  }
  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape" && !preview.open) {
      clearDraft();
      refresh();
    }
  }
  function accept(bitmap: ImageBitmap) {
    closePreview();
    photo?.close();
    photo = bitmap;
    history = startHistory(createDocument(bitmap.width, bitmap.height));
    selected = null;
    clearDraft();
    view = {
      W: bitmap.width,
      H: bitmap.height,
      C: 1,
      D: 1,
      zoom: 1,
      pan: [0, 0],
    };
    $("empty").hidden = true;
    canvas.hidden = false;
    $("tools").hidden = false;
    $("view-tools").hidden = false;
    $("resolution").textContent = `${bitmap.width} × ${bitmap.height} px`;
    $("status").textContent = "Фото открыто локально. Правки хранятся до перезагрузки.";
    refresh();
  }
  let acceptedTransfer: Blob | string | undefined;
  function hasWork(): boolean {
    return !!(
      draft ||
      points.length ||
      live ||
      history?.current.marks.length ||
      history?.past.length ||
      history?.future.length
    );
  }
  function load(
    operation: () => Promise<ImageBitmap>,
    transfer?: Blob | string,
    signal?: AbortSignal,
  ) {
    const id = ++request;
    loading.abort();
    const controller = (loading = new AbortController());
    return run<Outcome>(async () => {
      if (id !== request || signal?.aborted) return "stale";
      try {
        const bitmap = await operation();
        if (id !== request || signal?.aborted) {
          bitmap.close();
          return "stale";
        }
        if (
          hasWork() &&
          !confirm("Заменить фото и удалить текущую разметку, черновик и историю?")
        ) {
          bitmap.close();
          return "cancelled";
        }
        accept(bitmap);
        acceptedTransfer = transfer;
        return "accepted";
      } catch (error) {
        if (typeof transfer === "string") throw error;
        if (id === request && !signal?.aborted && (error as Error).name !== "AbortError")
          $("status").textContent = `${(error as Error).message}. Можно выбрать другой файл.`;
      }
      return "invalid";
    }, controller.signal).catch((error): Outcome => {
      if (controller.signal.aborted || error.name === "AbortError") return "stale";
      throw error;
    });
  }
  const receive: Receiver = async (input, signal) => {
    if (input.to !== "measure") return "invalid";
    const { image } = input;
    if (image.id === acceptedTransfer) return "accepted";
    return load(
      async () => {
        let file = asFile(image);
        const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        if (String.fromCharCode(...header.slice(8)) === "WEBP") {
          if (
            !confirm(
              "Замеры принимают JPG и PNG. Подготовить PNG из WebP? Размер файла может вырасти.",
            )
          )
            throw Error("Преобразование отменено.");
          const bitmap = await createImageBitmap(file);
          const canvas = document.createElement("canvas");
          try {
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
            const blob = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob(resolve, "image/png"),
            );
            if (!blob) throw Error("Не удалось подготовить PNG.");
            file = new File([blob], "copy.png", { type: "image/png" });
          } finally {
            bitmap.close();
            canvas.width = canvas.height = 0;
          }
        }
        signal.throwIfAborted();
        return openPhoto(file);
      },
      image.id,
      signal,
    );
  };
  async function legacyOpen(blob: Blob, name: string, signal: AbortSignal) {
    if (acceptedTransfer === blob || signal.aborted) return;
    cameraAbort?.abort();
    await load(() => openPhoto(new File([blob], name, { type: blob.type })), blob, signal);
  }
  $("start").onclick = $("open").onclick = () => file.click();
  file.onchange = () => {
    const source = file.files?.[0];
    file.value = "";
    if (source) {
      cameraAbort?.abort();
      load(() => openPhoto(source));
    }
  };
  $("camera").onclick = () => {
    if (cameraAbort) {
      cameraAbort.abort();
      return;
    }
    const controller = new AbortController();
    cameraAbort = controller;
    $("camera").textContent = "Отменить камеру";
    $("status").textContent = "Ожидаем доступ к камере";
    load(() => capture(controller.signal, root)).finally(() => {
      if (cameraAbort === controller) {
        cameraAbort = null;
        $("camera").textContent = "Камера";
      }
      if ($("status").textContent === "Ожидаем доступ к камере")
        $("status").textContent = "Камера закрыта. Можно открыть фото.";
    });
  };
  function zoom(factor: number, x = view.C / 2, y = view.D / 2) {
    const p = toPhoto(x, y, view, true)!;
    view = centerAt({ ...view, zoom: Math.max(1, Math.min(6, view.zoom * factor)) }, p, x, y);
    if (view.zoom === 1) view.pan = [0, 0];
    render();
  }
  $("plus").onclick = () => zoom(1.3);
  $("minus").onclick = () => zoom(1 / 1.3);
  $("fit").onclick = () => {
    view = { ...view, zoom: 1, pan: [0, 0] };
    render();
  };
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false },
  );
  const pointers = new Map<number, [number, number]>();
  let multi = false,
    start: [number, number] | null = null,
    oldView: View | null = null,
    pinch = 0,
    pinchCenter: [number, number] = [0, 0];
  const coords = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const onPointerDown = (e: PointerEvent) => {
    if (!history || !form.hidden) return;
    const p = coords(e);
    pointers.set(e.pointerId, p);
    canvas.setPointerCapture(e.pointerId);
    if (pointers.size > 1) {
      multi = true;
      live = null;
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
      pinchCenter = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      render();
      return;
    }
    start = p;
    oldView = { ...view };
    const mark = chosen();
    if (mark) {
      const ends = (["a", "b"] as const)
        .map((end) => ({
          end,
          d: Math.hypot(...toScreen(mark[end], view).map((v, i) => v - p[i])),
        }))
        .sort((a, b) => a.d - b.d);
      if (ends[0].d <= 22) {
        activeEnd = ends[0].end;
        live = mark;
        render();
      }
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    const p = coords(e);
    pointers.set(e.pointerId, p);
    if (multi) {
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()],
          d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const nextCenter: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (pinch > 0) {
          const anchor = toPhoto(...pinchCenter, view, true)!;
          view = centerAt(
            { ...view, zoom: Math.max(1, Math.min(6, (view.zoom * d) / pinch)) },
            anchor,
            ...nextCenter,
          );
          render();
        }
        pinch = d;
        pinchCenter = nextCenter;
      }
      return;
    }
    if (live) {
      live = { ...live, [activeEnd]: toPhoto(...p, view, true)! };
      render();
    } else if (tool === "pan" && start && oldView) {
      view = clampPan({
        ...view,
        pan: [oldView.pan[0] + p[0] - start[0], oldView.pan[1] + p[1] - start[1]],
      });
      render();
    }
  };
  function finish(e: PointerEvent, cancelled: boolean) {
    if (!pointers.has(e.pointerId)) return;
    const p = coords(e);
    pointers.delete(e.pointerId);
    if (multi || cancelled) {
      live = null;
      if (!pointers.size) multi = false;
      render();
      return;
    }
    if (live) {
      const m = live;
      live = null;
      if (!cancelled)
        try {
          apply(replaceMark(current(), m));
        } catch {
          render();
        }
      return;
    }
    if (tool === "pan") return;
    const point = toPhoto(...p, view);
    if (!point) return;
    const found = [...current().marks].reverse().find((m) => {
      const g = geometry(view),
        label = labelLayout(ctx, m, view.W, view.H, 13 / g.s);
      if (
        Math.abs(p[0] - (g.x + label.x * g.s)) <= Math.max(22, (label.width * g.s) / 2) &&
        Math.abs(p[1] - (g.y + label.y * g.s)) <= Math.max(22, (label.height * g.s) / 2)
      )
        return true;
      const a = toScreen(m.a, view),
        b = toScreen(m.b, view),
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        t = Math.max(
          0,
          Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)),
        );
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < 22;
    });
    if (!points.length && found) {
      selected = found.id;
      refresh();
      return;
    }
    selected = null;
    points.push(point);
    if (points.length === 2) {
      const [a, b] = points;
      points = [];
      makeDraft(a, b);
    }
    refresh();
  }
  const observer = new ResizeObserver(render);
  function viewport() {
    root.style.setProperty("--visible-height", window.visualViewport!.height + "px");
    render();
  }
  const preview = $<HTMLDialogElement>("preview");
  const exportImage = $<HTMLImageElement>("export-image");
  const format = $<HTMLSelectElement>("format");
  let exportRequest = 0;
  let ready: { file: File; url: string; id: string; revision: number } | null = null;

  let transfer: AbortController | undefined;
  function invalidateExport() {
    transfer?.abort();
    $("compress-copy").setAttribute("disabled", "");
    ++exportRequest;
    exportImage.hidden = true;
    exportImage.removeAttribute("src");
    if (ready) URL.revokeObjectURL(ready.url);
    ready = null;
    $("download").setAttribute("disabled", "");
    $("check-furniture").setAttribute("disabled", "");
    $("share").setAttribute("disabled", "");
  }
  function closePreview() {
    invalidateExport();
    if (preview.open) preview.close();
  }
  function sameDocument(id: string, revision: number) {
    return history?.current.id === id && history.current.revision === revision;
  }
  async function preparePreview() {
    invalidateExport();
    if (!photo || !history || !preview.open) return;
    const doc = current();
    const request = exportRequest;
    const mime = format.value as ExportMime;
    const valid = () =>
      preview.open && request === exportRequest && sameDocument(doc.id, doc.revision);
    $("retry").hidden = true;
    $("export-status").textContent = "Готовим файл…";
    let url: string | undefined;
    try {
      const file = await run(() => prepare(photo!, doc, mime), listeners.signal);
      if (!valid()) return;
      url = URL.createObjectURL(file);
      ready = { file, url, id: doc.id, revision: doc.revision };
      exportImage.src = url;
      await exportImage.decode();
      if (!valid()) return;
      if (exportImage.naturalWidth !== doc.W || exportImage.naturalHeight !== doc.H)
        throw new Error("Неверные размеры файла");
      exportImage.hidden = false;
      $("download").removeAttribute("disabled");
      $("compress-copy").removeAttribute("disabled");
      $("check-furniture").removeAttribute("disabled");
      $("share").removeAttribute("disabled");
      $("export-status").textContent =
        `${doc.W} × ${doc.H} px · ${file.size.toLocaleString("ru-RU")} байт. Можно скачать или поделиться копией.`;
    } catch {
      if (!valid()) return;
      invalidateExport();
      $("retry").hidden = false;
      $("export-status").textContent =
        "Не удалось подготовить фото. Повторите или выберите другой формат.";
    }
  }
  $("save").onclick = () => {
    if (!photo || !history || !form.hidden) return;
    preview.showModal();
    void preparePreview();
  };
  $("back").onclick = closePreview;
  preview.addEventListener("cancel", (event) => {
    event.preventDefault();
    closePreview();
  });
  format.onchange = () => void preparePreview();
  $("retry").onclick = () => void preparePreview();
  function currentFile() {
    return ready &&
      preview.open &&
      sameDocument(ready.id, ready.revision) &&
      ready.file.type === format.value
      ? ready
      : null;
  }
  $("compress-copy").onclick = async () => {
    const result = currentFile();
    if (!result || exportImage.hidden) return;
    transfer = new AbortController();
    $("compress-copy").setAttribute("disabled", "");
    const image = derive(original(result.file), result.file, result.file.name, "marked");
    const outcome = await send({ to: "compress", image }, transfer.signal);
    if (currentFile() === result) {
      $("compress-copy").removeAttribute("disabled");
      $("export-status").textContent =
        outcome === "cancelled"
          ? "Сжатие занято. Открытая работа сохранена."
          : "Не удалось передать файл. Попробуйте ещё раз.";
    }
  };
  $("download").onclick = () => {
    const result = currentFile();
    if (!result) return;
    // Embedded downloads need the top-level document in Firefox and WebKit.
    const container = (import.meta.env.DEV ? window.frameElement?.parentElement : null) ?? preview;
    const link = container.ownerDocument.createElement("a");
    link.href = result.url;
    link.download = result.file.name;
    container.append(link);
    link.click();
    link.remove();
    $("export-status").textContent =
      "Запрошено скачивание. Если фото открылось, сохраните его через меню устройства.";
  };
  $("share").onclick = async () => {
    const result = currentFile();
    if (!result) return;
    $("share").setAttribute("disabled", "");
    const state = await shareFile(result.file);
    if (currentFile() !== result) return;
    $("share").removeAttribute("disabled");
    $("export-status").textContent = {
      requested: "Системное меню завершило работу. Доставка файла не подтверждена.",
      cancelled: "Отправка отменена. Фото можно скачать.",
      unavailable: "Системная отправка недоступна. Скачайте фото.",
      failed: "Не удалось открыть системную отправку. Скачайте фото.",
    }[state];
  };

  const closeFurniture = installFurniture(root, {
    current: () => history?.current,
    ready: () => Boolean(currentFile() && !exportImage.hidden),
    closePreview,
  });

  let listeners: AbortController;
  function activate(host: HTMLElement) {
    active = true;
    host.replaceChildren(root);
    listeners = new AbortController();
    const { signal } = listeners;
    document.addEventListener("keydown", keydown, { signal });
    bindGestures(canvas, signal, { down: onPointerDown, move: onPointerMove, finish });
    observer.observe($("stage"));
    window.visualViewport?.addEventListener("resize", viewport, { signal });
    if (window.visualViewport) viewport();
    document.fonts.ready.then(render);
    refresh();
  }
  function suspend() {
    if (!active) return;
    active = false;
    ++request;
    loading.abort();
    cameraAbort?.abort();
    closePreview();
    closeFurniture();
    listeners.abort();
    observer.disconnect();
    cancelAnimationFrame(frame);
    if (pointers.size && oldView) view = oldView;
    pointers.clear();
    live = start = oldView = null;
    multi = false;
    canvas.width = canvas.height = 0;
    root.remove();
  }
  function dispose() {
    suspend();
    photo?.close();
    photo = history = null;
    acceptedTransfer = undefined;
  }
  return { activate, suspend, dispose, ...(import.meta.env.DEV ? { legacyOpen } : {}), receive };
}
