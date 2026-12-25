import { bindInputs } from "../../app/inputs";
import { run } from "../../app/jobs";
import { prefs } from "../../app/preferences";
import type { Screen } from "../../app/registry";
import { asFile, original } from "../../app/session";
import { send } from "../../app/shell";
import { bindResultShare } from "../../share";
import { exportPng } from "./png";
import { render } from "../../media/raster";
import { selection, type Area } from "./selection";
import template from "./view.html?raw";
import "../../app/media.css";
import "../../app/photo-workflow.css";
import "./style.css";

type Source = { file: File; transferId?: string };

function cover(canvas: HTMLCanvasElement, { x, y, w, h }: Area) {
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(x, y, w, h);
}

export function createHide(): Screen {
  const root = document.createElement("div");
  root.className = "hide-tool";
  root.innerHTML = '<div class="wrap">' + template + "</div>";
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const file = get<HTMLInputElement>("#file"), surface = get("#surface");
  const apply = get<HTMLButtonElement>("#apply"), undo = get<HTMLButtonElement>("#undo");
  const save = get<HTMLAnchorElement>("#save"), error = get("#error");
  let life = new AbortController(), job: AbortController | undefined;
  let source: Source | undefined, canvas: HTMLCanvasElement | undefined;
  let areas: Area[] = [], output: Blob | undefined, url = "";

  const refreshShare = bindResultShare(get("#share"), get("#share-status"), save.download, () => isReady() ? output : undefined);
  let transfer: AbortController | undefined;

  function releaseLink() {
    save.removeAttribute("href");
    if (url) URL.revokeObjectURL(url);
    url = "";
  }
  function releaseCanvas() {
    if (!canvas) return;
    canvas.remove();
    canvas.width = canvas.height = 0;
    canvas = undefined;
  }
  const tool = selection(surface, area => {
    if (!canvas || job) return;
    cover(canvas, area);
    areas.push(area);
    output = undefined;
    error.hidden = true;
  }, update);

  function isReady() {
    return !!output && !!canvas && !job && !tool.pending && root.isConnected;
  }
  function update() {
    const ready = isReady();
    if (!ready) transfer?.abort();
    refreshShare();
    if (!ready && url) releaseLink();
    if (ready && !url) save.href = url = URL.createObjectURL(output!);
    get("#result").hidden = !ready;
    get("#drop").hidden = !!source;
    get("#photo").hidden = !source;
    get("#view").hidden = !canvas;
    get("#retry").hidden = !source || !!canvas || !!job;
    get(".fox").hidden = !prefs.value.fox || !!job || !error.hidden;
    surface.inert = !!job;
    undo.disabled = !!job || !canvas || (!areas.length && !tool.pending);
    // WebKit can lose a click when blur replaces the pressed button's text node.
    const label = tool.pending ? "Отменить выбор" : "Отменить последнее";
    if (undo.textContent !== label) undo.textContent = label;
    apply.hidden = ready || !!job;
    apply.disabled = !areas.length || !canvas || !!job || tool.pending;
    get("#cancel").hidden = !job;
    get("#status").textContent = job ? "Обрабатываем фото…" :
      tool.pending ? "Укажите второй угол" : ready ? "Копия готова" :
      !source ? "Выберите фотографию" : !canvas ? "Фото не отображается" :
      !areas.length ? "Отметьте первую область" :
      "Закрыто областей — " + areas.length;
    const pointer = surface.matches(":focus-visible") ? "Указатель " + tool.position : "";
    get("#hint").textContent = job ? "" :
      ready ? "PNG · " + output!.size.toLocaleString("ru-RU") + " байт" + (pointer ? " · " + pointer : "") :
      pointer ? pointer :
      areas.length ? "Проверьте, что всё важное закрыто." : "Выделите фрагменты вручную.";
  }

  // Rebuild only on undo or resume. Never keep a bitmap history or link to the input.
  async function display(next: Source, marks: Area[], signal: AbortSignal) {
    const image = await render(next.file, () => !signal.aborted);
    if (signal.aborted) {
      image.canvas.width = image.canvas.height = 0;
      signal.throwIfAborted();
    }
    for (const mark of marks) cover(image.canvas, mark);
    releaseCanvas();
    if (source !== next || areas !== marks) output = undefined;
    source = next;
    areas = marks;
    canvas = image.canvas;
    surface.prepend(canvas);
    error.hidden = true;
    get("#name").textContent = next.file.name;
    get("#source").textContent = image.w + " × " + image.h + " px";
    tool.reset(image.w, image.h);
  }

  function stop() {
    job?.abort();
    job = undefined;
    update();
  }
  function fail(message: string) {
    error.textContent = message;
    error.hidden = false;
    update();
  }
  async function process(work: (signal: AbortSignal) => Promise<void>, focus?: HTMLElement) {
    job?.abort();
    const controller = job = new AbortController();
    error.hidden = true;
    tool.cancel();
    try {
      await run(work, controller.signal);
    } catch (e) {
      if (!controller.signal.aborted)
        fail(e instanceof Error && !(e instanceof RangeError) ? e.message : "Не удалось обработать фото.");
    } finally {
      if (job === controller) {
        stop();
        if (error.hidden) focus?.focus({ preventScroll: true });
      }
    }
  }

  function restore() {
    const original = source;
    if (original && !canvas) void process(s => display(original, areas, s));
    else update();
  }
  get("#retry").onclick = restore;
  const replace = () => !source || confirm("Заменить текущее фото и удалить его области и копию из этого инструмента?");
  function load(files: File[]) {
    if (files.length !== 1) return fail("Выберите одно фото.");
    if (replace()) void process(s => display({ file: files[0] }, [], s), surface);
  }
  get("#choose").onclick = get("#replace").onclick = () => file.click();
  file.onchange = () => {
    const files = Array.from(file.files ?? []);
    file.value = "";
    if (files.length) load(files);
  };
  root.onkeydown = e => {
    if (e.key === "Escape" && tool.pending) tool.cancel();
  };
  undo.onclick = () => {
    if (tool.pending) return tool.cancel();
    const original = source;
    if (original && areas.length) void process(s => display(original, areas.slice(0, -1), s), surface);
  };
  apply.onclick = () => {
    const frame = canvas;
    if (!frame || apply.disabled) return;
    void process(async signal => {
      const png = await exportPng(frame, signal);
      signal.throwIfAborted();
      output = png;
    }, save);
  };
  get("#cancel").onclick = () => {
    stop();
    get("#status").textContent = "Обработка отменена";
    (canvas ? (output ? save : surface) : source ? get("#retry") : get("#choose")).focus();
  };
  function clear() {
    stop();
    releaseLink();
    releaseCanvas();
    source = output = undefined;
    areas = [];
    get("#name").textContent = get("#source").textContent = error.textContent = "";
    error.hidden = true;
    tool.cancel();
  }
  get("#remove").onclick = () => {
    clear();
    get("#choose").focus();
  };

  get("#send-pdf").onclick = async () => {
    if (!isReady() || transfer) return;
    const copy = original(new File([output!], save.download, { type: "image/png" }));
    const controller = transfer = new AbortController();
    try {
      await send({ to: "photo-pdf", images: [copy] }, controller.signal);
    } finally {
      if (transfer === controller) transfer = undefined;
    }
  };

  function suspend() {
    root.remove();
    life.abort();
    stop();
    tool.cancel();
    releaseCanvas();
    releaseLink();
  }
  return {
    async receive(input, signal) {
      if (input.to !== "hide") return "invalid";
      if (signal.aborted) return "stale";
      if (source?.transferId === input.image.id) return "accepted";
      if (!replace()) return "cancelled";
      const next = { file: asFile(input.image), transferId: input.image.id };
      await run(s => display(next, [], s), signal);
      return "accepted";
    },
    activate(host) {
      life = new AbortController();
      host.replaceChildren(root);
      bindInputs(root, load, life.signal);
      restore();
    },
    suspend,
    dispose() {
      suspend();
      clear();
    },
  };
}
