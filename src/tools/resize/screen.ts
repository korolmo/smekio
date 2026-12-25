import { bindInputs } from "../../app/inputs";
import { run } from "../../app/jobs";
import { prefs } from "../../app/preferences";
import { forgetPhoto } from "../../app/shell";
import type { Screen } from "../../app/registry";
import { asFile } from "../../app/session";
import { read, render, encode } from "../../media/raster";
import { Codec } from "../compress/codec";
import { matchingPreview } from "../../app/photo-task";
import type { Frame } from "../requirements/frame";
import template from "./view.html?raw";
import "../../app/media.css";
import "../../app/photo-workflow.css";
import "./style.css";

type Source = Omit<Awaited<ReturnType<typeof read>>, "canvas"> & { transferId?: string };
type Size = { w: number; h: number };
const formatName = (kind: string) => kind === "jpeg" ? "JPG" : kind === "webp" ? "WebP" : "PNG";
const describe = ({ w, h }: Size, kind: string, blob: Blob, unit = "Б") =>
  w + " × " + h + " px · " + formatName(kind) + " · " + blob.size.toLocaleString("ru-RU") + " " + unit;

export function createResize(): Screen {
  const root = document.createElement("div");
  root.className = "resize-tool";
  root.innerHTML = '<div class="wrap">' + template + "</div>";
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const file = get<HTMLInputElement>("#file");
  const width = get<HTMLInputElement>("#width"), height = get<HTMLInputElement>("#height");
  const format = get<HTMLSelectElement>("#format"), accept = get<HTMLInputElement>("#accept");
  const apply = get<HTMLButtonElement>("#apply"), save = get<HTMLAnchorElement>("#save");
  const preview = get<HTMLImageElement>("img");
  let life = new AbortController(), job: AbortController | undefined;
  let source: Source | undefined, output: Blob | undefined;
  let linkedLimit: number | undefined, linkedFrame: Frame | undefined;
  let url = "", side = width;

  function release() {
    preview.removeAttribute("src");
    save.removeAttribute("href");
    if (url) URL.revokeObjectURL(url);
    url = "";
  }

  function showImage() {
    release();
    if (!source || !root.isConnected) return;
    url = URL.createObjectURL(output ?? source.file);
    preview.src = url;
    preview.alt = output ? "Готовая копия" : "Исходное фото";
    get("#caption").textContent = output ? "Копия" : "Оригинал";
    if (output) save.href = url;
  }

  function target() {
    const w = Number(width.value), h = Number(height.value);
    if (!/^\d+$/.test(width.value) || !/^\d+$/.test(height.value) ||
        w < 1 || h < 1 || Math.max(w, h) > 8192 || w * h > 16_000_000) return;
    return { w, h };
  }

  function kind() {
    return format.value === "same" ? source?.kind : format.value;
  }

  function update() {
    const size = target(), type = kind();
    const matte = source?.alpha && type === "jpeg";
    get("#matte").hidden = !matte;
    const shared = get("#shared-conditions");
    shared.hidden = linkedLimit === undefined && !linkedFrame;
    shared.textContent = [linkedLimit === undefined ? "" : `Лимит: до ${linkedLimit} КБ.`,
      linkedFrame ? "Сохранён способ кадрирования из требований." : ""].filter(Boolean).join(" ");
    get("#drop").hidden = !!source;
    get(".fox").hidden = !prefs.value.fox || !!job || !get("#error").hidden;
    get("#photo").hidden = !source;
    get<HTMLFieldSetElement>("#options").disabled = !!job;
    get("#result").hidden = !output || !!job;
    get("#cancel").hidden = !job;
    apply.hidden = !!job || !!output;
    apply.disabled = !source || !size || !!job || (!!matte && !accept.checked);
    const status = get("#status"), hint = get("#hint");
    if (job) {
      status.textContent = "Обрабатываем фото…";
      hint.textContent = "";
    } else if (!source) {
      status.textContent = "Выберите фотографию";
      hint.textContent = "Размер и формат можно задать заранее.";
    } else if (!size || !type) {
      status.textContent = "Проверьте размер";
      hint.textContent = "Введите целое число от 1 до 8192. В кадре должно быть не больше 16 Мп.";
    } else if (output) {
      status.textContent = output === source.file ? "Без изменений" : "Копия готова";
      hint.textContent = describe(size, type, output, "байт");
    } else {
      status.textContent = size.w + " × " + size.h + " px · " + formatName(type);
      hint.textContent = matte && !accept.checked ? "Подтвердите белый фон или выберите PNG." :
        size.w > source.w || size.h > source.h ? "При увеличении фото может потерять чёткость." :
        "Оригинал останется без изменений.";
    }
  }

  function change() {
    if (output) {
      output = undefined;
      showImage();
    }
    get("#error").hidden = true;
    update();
  }

  function dimensions(input: HTMLInputElement) {
    linkedFrame = undefined;
    side = input;
    const other = side === width ? height : width;
    const value = Number(side.value);
    other.value = "";
    if (source && /^\d+$/.test(side.value) && value > 0 && value <= 8192) {
      const scaled = side === width ? value * source.h / source.w : value * source.w / source.h;
      other.value = String(Math.max(1, Math.round(scaled)));
    }
    change();
  }

  function reset() {
    linkedLimit = linkedFrame = undefined;
    width.value = source ? String(source.w) : "";
    height.value = source ? String(source.h) : "";
    format.value = "same";
    accept.checked = false;
    change();
  }

  function stop() {
    job?.abort();
    job = undefined;
    update();
  }

  function error(message: string) {
    get("#error").textContent = message;
    get("#error").hidden = false;
    update();
  }

  async function process(work: (signal: AbortSignal) => Promise<void>, focus?: HTMLElement) {
    job?.abort();
    const controller = job = new AbortController();
    get("#error").hidden = true;
    update();
    try {
      await run(work, controller.signal);
    } catch (e) {
      if (!controller.signal.aborted)
        error(e instanceof Error && !(e instanceof RangeError) ? e.message : "Не удалось открыть фото.");
    } finally {
      if (job === controller) {
        stop();
        if (get("#error").hidden) focus?.focus({ preventScroll: true });
      }
    }
  }

  const canReplace = () => !source || confirm("Заменить текущее фото и убрать его копию из инструмента?");

  async function open(input: File, signal: AbortSignal, transferId?: string) {
    const { canvas, ...next } = await read(input, () => !signal.aborted);
    canvas.width = canvas.height = 0;
    signal.throwIfAborted();
    const replacing = !!source;
    source = { ...next, transferId };
    output = undefined;
    linkedLimit = linkedFrame = undefined;
    accept.checked = false;
    get("#error").hidden = true;
    get("#name").textContent = input.name;
    get("#source").textContent = describe(next, next.kind, input);
    if (replacing || !side.value) {
      width.value = String(next.w);
      height.value = String(next.h);
    } else dimensions(side);
    showImage();
  }

  function load(files: File[]) {
    if (files.length !== 1) return error("Выберите одно фото.");
    if (canReplace()) void process(async signal => {
      const previous = source?.file;
      await open(files[0], signal);
      if (previous && previous !== files[0]) forgetPhoto(previous);
    });
  }

  apply.onclick = () => {
    const size = target(), type = kind(), src = source;
    if (!size || !type || !src || job || apply.disabled) return;
    void process(async (signal) => {
      if (size.w === src.w && size.h === src.h && type === src.kind && (!linkedFrame || linkedFrame.mode === "crop") &&
        (linkedLimit === undefined || src.file.size <= linkedLimit * 1000)) {
        output = src.file;
      } else if (linkedLimit !== undefined || linkedFrame) {
        const decoded = await Codec.read(src.file, () => !signal.aborted);
        try {
          const result = await Codec.compress(decoded, { kind: type, limit: (linkedLimit ?? 0) * 1000,
            mode: linkedLimit === undefined ? "manual" : "limit", quality: 0.92, color: "#ffffff",
            scale: 1, low: true, lossy: false, dimensions: { ...size, frame: linkedFrame } }, () => !signal.aborted);
          signal.throwIfAborted();
          if (linkedLimit !== undefined && result.blob.size > linkedLimit * 1000)
            throw Error(`Лимит превышен на ${result.blob.size - linkedLimit * 1000} байт. Измените условия в сжатии или требованиях.`);
          output = result.blob;
        } finally { decoded.canvas.width = decoded.canvas.height = 0; }
      } else {
        const color = type === "jpeg" && src.alpha ? "#fff" : undefined;
        const { canvas } = await render(src.file, () => !signal.aborted, { ...size, color });
        try {
          signal.throwIfAborted();
          const blob = await encode(canvas, "image/" + type, 0.92, signal);
          signal.throwIfAborted();
          output = blob;
        } finally {
          canvas.width = canvas.height = 0;
        }
      }
      nameOutput(src.file, size, type);
      showImage();
    }, save);
  };

  function nameOutput(input: File, size: Size, type: string) {
    save.download = input.name.replace(/\.[^.]+$/, "") + "-" + size.w + "x" + size.h +
      "." + (type === "jpeg" ? "jpg" : type);
  }

  get("#choose").onclick = get("#replace").onclick = () => file.click();
  file.onchange = () => {
    const files = Array.from(file.files ?? []);
    file.value = "";
    if (files.length) load(files);
  };
  width.oninput = () => dimensions(width);
  height.oninput = () => dimensions(height);
  format.onchange = () => {
    accept.checked = false;
    change();
  };
  accept.onchange = change;
  get("#reset").onclick = reset;
  get("#cancel").onclick = () => {
    stop();
    get("#status").textContent = "Обработка отменена";
    (output ? save : source ? apply : get("#choose")).focus();
  };
  function removePhoto() {
    stop();
    release();
    source = output = undefined;
    get("#name").textContent = get("#source").textContent = "";
    save.removeAttribute("download");
    reset();
  }
  get("#remove").onclick = () => {
    if (source) forgetPhoto(source.file);
    removePhoto();
    get("#choose").focus();
  };

  function suspend() {
    life.abort();
    stop();
    release();
    root.remove();
  }
  return {
    photoTask: {
      discard: removePhoto,
      current() {
        if (!source) return;
        const size = target() ?? { w: source.w, h: source.h }, type = kind() ?? source.kind;
        const matte = source.alpha && type === "jpeg" ? "#ffffff" : undefined;
        return { file: source.file, ...size, kind: type, kb: linkedLimit, frame: linkedFrame, matte, matteConfirmed: !!matte && accept.checked,
          preview: output ? { blob: output, ...size, kind: type, matte: source.alpha && type === "jpeg" ? "#ffffff" : undefined } : undefined };
      },
      async adopt(draft) {
        await process(async signal => {
          if (source?.file !== draft.file) await open(draft.file, signal);
          if (!source) return;
          if (kind() !== draft.kind) accept.checked = false;
          width.value = String(draft.w);
          format.value = draft.kind;
          height.value = String(draft.h);
          linkedLimit = draft.kb;
          linkedFrame = draft.frame;
          accept.checked = !!source.alpha && draft.kind === "jpeg" && draft.matte === "#ffffff" && !!draft.matteConfirmed;
          const preview = matchingPreview(draft, draft.w, draft.h, draft.kind, linkedLimit === undefined ? undefined : linkedLimit * 1000);
          output = preview && !(source.alpha && draft.kind === "jpeg" && (!accept.checked || preview.matte !== "#ffffff")) ? preview.blob : undefined;
          if (output) nameOutput(source.file, draft, draft.kind);
          showImage();
        });
      },
    },
    async receive(input, signal) {
      if (input.to !== "resize") return "invalid";
      if (signal.aborted) return "stale";
      if (source?.transferId === input.image.id) return "accepted";
      if (!canReplace()) return "cancelled";
      const copy = asFile(input.image);
      const id = input.image.id;
      await run((s) => open(copy, s, id), signal);
      return "accepted";
    },
    activate(host) {
      life = new AbortController();
      host.replaceChildren(root);
      bindInputs(root, load, life.signal);
      showImage();
      update();
    },
    suspend,
    dispose() {
      suspend();
      source = output = undefined;
    },
  };
}
