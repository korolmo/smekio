import type { Screen } from "../../app/registry";
import { bindInputs } from "../../app/inputs";
import { render, encode } from "../../media/raster";
import { send } from "../../app/shell";
import { original as imageRef } from "../../app/session";
import { applyMask, segment } from "./cutout";
import { setupBrush } from "./brush";
import "../../app/media.css";
import "../../app/photo-workflow.css";
import "./style.css";
import template from "./view.html?raw";

type Photo = { file: File; preview: HTMLCanvasElement; mask?: HTMLCanvasElement };

export function createRemoveBg(): Screen {
  const root = document.createElement("div");
  root.className = "document-pdf bg-tool";
  root.innerHTML = `<div class="wrap">${template}</div>`;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const file = $<HTMLInputElement>("file"), white = $<HTMLInputElement>("white");
  const canvas = $<HTMLCanvasElement>("preview");
  let photo: Photo | undefined, job: AbortController | undefined, life: AbortController | undefined;
  let original = false;
  const brush = setupBrush(root, canvas, () => show(false));
  function refresh() {
    const ready = !!photo?.mask;
    $("drop").hidden = !!photo;
    $("editor").hidden = !photo;
    $("compare").hidden = $("save").hidden = !ready;
    $("products").hidden = $("products-hint").hidden = !ready;
    $("apply").hidden = $("hint").hidden = ready;
    $("cancel").hidden = !job || !photo;
    $("original").setAttribute("aria-pressed", String(original));
    $("processed").setAttribute("aria-pressed", String(!original));
    root.querySelectorAll<HTMLButtonElement | HTMLInputElement>("button:not(#cancel),input").forEach(el => el.disabled = !!job);
    $("brush").hidden = !ready;
    brush.refresh(ready && !job);
  }
  function show(before: boolean) {
    if (!photo) return;
    original = before;
    if (canvas.width !== photo.preview.width) canvas.width = photo.preview.width;
    if (canvas.height !== photo.preview.height) canvas.height = photo.preview.height;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo.preview, 0, 0);
    if (!before && photo.mask) {
      applyMask(canvas, brush.mask(photo.mask), white.checked);
      brush.mark();
    }
    canvas.setAttribute("aria-label", before || !photo.mask ? "Исходное фото" : white.checked ? "Объект на белом фоне" : "Объект на прозрачном фоне");
    refresh();
  }
  function clear() {
    brush.reset();
    if (photo) photo.preview.width = photo.preview.height = 0;
    photo = undefined;
    canvas.width = canvas.height = 0;
    $("filename").textContent = $("dimensions").textContent = $("status").textContent = "";
    $("error").hidden = true;
    $<HTMLInputElement>("transparent").checked = true;
    refresh();
  }
  function cancel() {
    if (!job) return;
    job.abort();
    job = undefined;
    $("status").textContent = "Обработка отменена. Можно повторить.";
    refresh();
  }
  async function run(status: string, operation: (signal: AbortSignal) => Promise<void>) {
    if (job) return;
    const controller = job = new AbortController();
    $("status").textContent = status;
    $("error").hidden = true;
    refresh();
    try { await operation(controller.signal); }
    catch (error) {
      if (controller.signal.aborted) return;
      $("status").textContent = "";
      $("error").textContent = error instanceof Error ? error.message : "Не удалось обработать фото.";
      $("error").hidden = false;
    } finally {
      if (job === controller) { job = undefined; refresh(); }
    }
  }
  function receive(files: File[]) {
    if (!files.length || job || !brush.canDiscard()) return;
    void run("Открываем фото…", async signal => {
      if (files.length !== 1) throw Error("Выберите одно фото.");
      const next = files[0];
      if (next.size > 32 * 1024 * 1024) throw Error("Выберите фото до 32 МиБ.");
      const { canvas: preview, w, h } = await render(next, () => !signal.aborted, (width, height) => {
        const scale = Math.min(1, 1400 / Math.max(width, height));
        return { w: Math.max(1, Math.round(width * scale)), h: Math.max(1, Math.round(height * scale)) };
      });
      signal.throwIfAborted();
      clear();
      photo = { file: next, preview };
      $("filename").textContent = next.name;
      $("dimensions").textContent = `${w} × ${h} пикселей`;
      show(true);
    });
  }
  $("choose").onclick = $("replace").onclick = () => file.click();
  file.onchange = () => { receive(Array.from(file.files ?? [])); file.value = ""; };
  $("clear").onclick = () => { if (brush.canDiscard()) { clear(); $("choose").focus(); } };
  $("cancel").onclick = cancel;
  $("original").onclick = () => { brush.close(); show(true); };
  $("processed").onclick = white.onchange = $("transparent").onchange = () => show(false);
  $("apply").onclick = async () => {
    const current = photo;
    if (!current || job) return;
    await run("Загружаем модель для удаления фона…", async signal => {
      const mask = await segment(current.preview, signal, message => {
        if (!signal.aborted) $("status").textContent = message;
      });
      signal.throwIfAborted();
      current.mask = mask;
      show(false);
      $("status").textContent = "Фон удалён. Сравните результат с оригиналом.";
    });
    if (current.mask && root.isConnected) {
      $("processed").focus({ preventScroll: true });
      $("compare").scrollIntoView({ block: "nearest" });
    }
  };
  async function makePng(current: Photo, matte: boolean, signal: AbortSignal) {
    const { canvas: full } = await render(current.file, () => !signal.aborted);
    try {
      signal.throwIfAborted();
      applyMask(full, brush.mask(current.mask!), matte);
      return await encode(full, "image/png", undefined, signal);
    } finally { full.width = full.height = 0; }
  }
  $("save").onclick = () => {
    if (!photo?.mask || job) return;
    const current = photo;
    const matte = white.checked;
    void run("Готовим PNG в исходном размере…", async signal => {
      const png = await makePng(current, matte, signal);
      signal.throwIfAborted();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(png);
      link.download = (current.file.name.replace(/\.[^.]+$/, "") || "Фото") + (matte ? "-белый-фон.png" : "-без-фона.png");
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1500);
      $("status").textContent = "PNG готов. Можно выбрать другой фон и скачать ещё раз.";
    });
  };
  $("products").onclick = () => {
    if (!photo?.mask || job) return;
    const current = photo;
    void run("Готовим прозрачный PNG в исходном размере…", async signal => {
      const png = await makePng(current, false, signal);
      signal.throwIfAborted();
      if (png.size > 32 * 1024 * 1024) throw Error("Готовый PNG больше 32 МиБ. Выберите фото меньшего размера.");
      const name = (current.file.name.replace(/\.[^.]+$/, "") || "Фото") + "-без-фона.png";
      const copy = imageRef(new File([png], name, { type: "image/png" }));
      const outcome = await send({ to: "products", image: copy }, signal, $("products"));
      if (outcome === "accepted" && photo === current) $("status").textContent = "PNG передан.";
      else if (!signal.aborted) $("status").textContent = "Передача не выполнена. Можно повторить.";
    });
  };
  function suspend() {
    life?.abort(); cancel(); brush.close();
    if (photo?.mask) show(original);
    root.remove();
  }
  refresh();
  return {
    activate(host) { life = new AbortController(); host.replaceChildren(root); bindInputs(root, receive, life.signal); },
    suspend,
    dispose() { suspend(); clear(); },
  };
}
