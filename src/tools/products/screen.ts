import type { Screen } from "../../app/registry";
import { bindInputs } from "../../app/inputs";
import { asFile } from "../../app/session";
import { render, encode } from "../../media/raster";
import { applyMask, createSegmenter } from "../remove-bg/cutout";
import { create, unique } from "../../files/zip";
import { makeCard, productCrop } from "./card";
import "../../app/media.css";
import "../../app/photo-workflow.css";
import "./style.css";
import view from "./view.html?raw";

type Item = { file: File; name: string; mask?: HTMLCanvasElement; blob?: Blob; url?: string; error?: string };
const message = (error: unknown) => error instanceof Error ? error.message : "Не удалось обработать фото.";
function release(canvas?: HTMLCanvasElement) { if (canvas) canvas.width = canvas.height = 0; }

export function createProducts(): Screen {
  const root = document.createElement("div");
  root.className = "document-pdf products-tool";
  root.innerHTML = `<div class="wrap">${view}</div>`;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const file = $<HTMLInputElement>("file"), size = $<HTMLSelectElement>("size");
  const width = $<HTMLInputElement>("width"), height = $<HTMLInputElement>("height"), margin = $<HTMLInputElement>("margin");
  const ready = $<HTMLInputElement>("ready");
  let items: Item[] = [], job: AbortController | undefined, life: AbortController | undefined;
  function error(text = "") { $("error").textContent = text; $("error").hidden = !text; }
  function status(text = "") { $("status").textContent = text; }
  function removeResult(item: Item) {
    if (item.url) URL.revokeObjectURL(item.url);
    item.url = item.blob = item.error = undefined;
  }
  function settings() {
    const w = size.value === "square" ? 1200 : size.value === "portrait" ? 900 : width.valueAsNumber;
    const h = size.value === "custom" ? height.valueAsNumber : 1200;
    const m = margin.valueAsNumber;
    if (![w,h,m].every(Number.isInteger) || w < 64 || h < 64 || w > 4096 || h > 4096 || w * h > 4_000_000 || m < 0 || m > 45)
      throw Error("Размер от 64 до 4096 px, до 4 Мп. Поля — целое число от 0 до 45%.");
    return { w, h, m, transparent: ready.checked };
  }
  function save(blob: Blob, name: string) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob); link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1500);
  }
  function refresh() {
    $("drop").hidden = !!items.length;
    $("editor").hidden = !items.length;
    $("count").textContent = `Фото: ${items.length} из 10`;
    $("product-custom").hidden = size.value !== "custom";
    $("model-hint").textContent = ready.checked ? "Используем прозрачность файла без загрузки модели." : "При первом запуске ИИ загрузится около 16 МБ ресурсов.";
    $("cancel").hidden = !job;
    $("zip").hidden = !items.some(item => item.blob);
    root.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>("button:not(#cancel),input,select").forEach(el => el.disabled = !!job);
  }
  function display() {
    const results = items.map(item => {
      const article = document.createElement("article"); article.className = "product-item";
      const name = document.createElement("h3"); name.textContent = item.file.name;
      article.append(name);
      if (item.url && item.blob) {
        const img = document.createElement("img"); img.src = item.url; img.alt = `Готовая карточка — ${item.file.name}`;
        const button = document.createElement("button"); button.className = "soft"; button.textContent = "Скачать PNG";
        button.onclick = () => { if (!job && item.blob) save(item.blob, item.name); };
                const preview = document.createElement("a"); preview.href = item.url; preview.target = "_blank"; preview.rel = "noopener";
        preview.textContent = "Открыть карточку целиком";
        preview.setAttribute("aria-label", `Открыть карточку целиком — ${item.file.name}`);
        article.append(img, preview, button);
      } else {
        const p = document.createElement("p"); p.textContent = item.error ?? "Ожидает обработки"; article.append(p);
      }
      return article;
    });
    $("results").replaceChildren(...results);
    refresh();
  }
  function cancel() {
    if (!job) return;
    job.abort(); job = undefined;
    status("Обработка отменена. Готовые карточки сохранены. Можно повторить.");
    refresh();
  }
  function invalidate() {
    cancel(); items.forEach(removeResult); error(); status(); display();
  }
  function clear() {
    cancel(); items.forEach(item => { removeResult(item); release(item.mask); });
    items = []; error(); status(); display();
  }
  function receive(files: File[]) {
    if (!files.length || job) return;
    if (files.length > 10) { error("Выберите от 1 до 10 фото."); return; }
    clear();
    const names = new Set<string>();
    items = files.map(file => ({ file, name: unique((file.name.replace(/\.[^.]+$/, "") || "Фото") + "-товар.png", names) }));
    display(); $(ready.checked ? "ready" : "ai").focus();
  }
  async function run() {
    if (job || !items.length) return;
    let parameters;
    try { parameters = settings(); } catch (e) { error(message(e)); return; }
    const { w, h, m, transparent } = parameters;
    const controller = job = new AbortController(), signal = controller.signal;
    error(); refresh();
    const processor = createSegmenter();
    try {
      for (const [index, item] of items.entries()) {
        if (signal.aborted) return;
        if (item.blob) continue;
        let source: HTMLCanvasElement | undefined, card: HTMLCanvasElement | undefined;
        item.error = undefined;
        try {
          status(`Фото ${index + 1} из ${items.length}: открываем…`);
          if (item.file.size > 32 * 1024 * 1024) throw Error("Файл больше 32 МиБ.");
          const decoded = await render(item.file, () => !signal.aborted);
          source = decoded.canvas;
          signal.throwIfAborted();
          if (transparent) {
            if (decoded.kind !== "png")
              throw Error("Нужен PNG с прозрачным фоном.");
          } else {
            if (!item.mask) {
              status(`Фото ${index + 1}: загружаем модель…`);
              item.mask = await processor.segment(source, signal, text => { if (!signal.aborted) status(`Фото ${index + 1}: ${text}`); });
            }
            signal.throwIfAborted(); applyMask(source, item.mask, false);
          }
          card = makeCard(source, w, h, m, transparent);
          const png = await encode(card, "image/png", undefined, signal);
          signal.throwIfAborted();
          item.blob = png; item.url = URL.createObjectURL(png);
        } catch (e) {
          if (signal.aborted) return;
          item.error = message(e);
        } finally { release(source); release(card); }
        if (signal.aborted) return;
        display();
      }
    } finally { processor.dispose(); }
    if (job !== controller) return;
    job = undefined;
    const count = items.filter(item => item.blob).length;
    status(`Готово: ${count} из ${items.length}. Проверьте карточки.`);
    if (count < items.length) error(`Файлы с ошибками: ${items.length - count}. Проверьте сообщения и повторите обработку.`);
    display(); $("results-title").focus();
  }
  $("choose").onclick = $("replace").onclick = () => file.click();
  file.onchange = () => { receive(Array.from(file.files ?? [])); file.value = ""; };
  $("clear").onclick = () => { clear(); $("choose").focus(); };
  $("cancel").onclick = cancel;
  $("apply").onclick = () => void run();
  for (const id of ["ai", "ready", "size", "width", "height", "margin"]) $(id).oninput = invalidate;
  $("zip").onclick = async () => {
    if (job) return;
    const entries = items.flatMap(item => item.blob ? [{ name: item.name, blob: item.blob }] : []);
    if (!entries.length) return;
    const controller = job = new AbortController(); refresh(); status("Готовим ZIP…");
    try {
      const zip = await create(entries, () => !controller.signal.aborted);
      controller.signal.throwIfAborted(); save(zip, "Фото-товаров.zip"); status("ZIP готов.");
    } catch (e) { if (!controller.signal.aborted) error(message(e)); }
    finally { if (job === controller) { job = undefined; refresh(); } }
  };
  display();
  function suspend() { life?.abort(); cancel(); root.remove(); }
  return {
    activate(host) { life = new AbortController(); host.replaceChildren(root); bindInputs(root, receive, life.signal); },
    suspend,
    dispose() { suspend(); clear(); },
    async receive(input, signal) {
      if (input.to !== "products") return "invalid";
      if (signal.aborted) return "stale";
      if (job || (items.length && !confirm("Заменить текущую серию фото и её результаты вырезанным объектом?"))) return "cancelled";
      const next = asFile(input.image);
      if (next.size > 32 * 1024 * 1024) throw Error("Файл больше 32 МиБ.");
      const decoded = await render(next, () => !signal.aborted);
      try {
        signal.throwIfAborted();
        if (decoded.kind !== "png") throw Error("Нужен PNG с прозрачным фоном.");
        productCrop(decoded.canvas, true);
      } finally { release(decoded.canvas); }
      signal.throwIfAborted();
      ready.checked = true;
      receive([next]);
      return "accepted";
    },
  };
}
