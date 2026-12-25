import type { EditedPage } from "./operations";
import type { openThumbnails } from "./thumbnails";

type ThumbnailRenderer = Awaited<ReturnType<typeof openThumbnails>>;
type Item = EditedPage & { selected: boolean; card: HTMLLIElement; canvas: HTMLCanvasElement; check: HTMLInputElement; note: HTMLElement; controls: HTMLButtonElement[]; failed: boolean };
type Session = { abort: AbortController; observer: IntersectionObserver; visible: Set<Item>; renderer?: ThumbnailRenderer; busy: boolean; render?: { item: Item; abort: AbortController } };

export function installVisualPages(root: HTMLElement, changed: () => void) {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const panel = $("visual-panel"), list = $("visual-pages"), status = $("visual-status"), error = $("visual-error");
  const all = $<HTMLButtonElement>("visual-all"), none = $<HTMLButtonElement>("visual-none"), restore = $<HTMLButtonElement>("visual-reset"), retry = $<HTMLButtonElement>("visual-retry");
  let source: File | undefined, count = 0, items: Item[] = [], active = false, busy = false, session: Session | undefined, dragged: Item | undefined;
  const selected = () => items.filter(item => item.selected).map(({ number, turns }) => ({ number, turns }));
  function release(item: Item) {
    item.canvas.width = item.canvas.height = 0;
    delete item.canvas.dataset.ready;
    if (!item.failed) item.note.textContent = "Ожидает просмотра";
  }
  function stop() {
    const old = session;
    session = undefined;
    old?.observer.disconnect();
    old?.render?.abort.abort();
    old?.abort.abort();
    for (const item of items) release(item);
  }
  function showError(text: string) {
    error.textContent = text;
    error.hidden = retry.hidden = !text;
    retry.disabled = busy;
  }
  function controls() {
    const selectedCount = items.filter(item => item.selected).length;
    all.disabled = busy || !items.length || selectedCount === items.length;
    none.disabled = busy || selectedCount === 0;
    restore.disabled = busy || !source;
    retry.disabled = busy;
    items.forEach((item, index) => {
      item.check.disabled = busy;
      item.check.checked = item.selected;
      item.card.classList.toggle("selected", item.selected);
      item.card.draggable = !busy;
      item.controls.forEach((button, i) => button.disabled = busy || (i === 0 && index === 0) || (i === 1 && index === items.length - 1));
    });
  }
  function report(text: string) { status.textContent = text; }
  function update(text: string) { controls(); report(text); changed(); }
  function order() {
    for (const item of items) list.append(item.card);
    controls();
  }
  function move(item: Item, to: number) {
    const from = items.indexOf(item);
    if (busy || from < 0 || to < 0 || to >= items.length || from === to) return;
    items.splice(from, 1);
    items.splice(to, 0, item);
    order();
    update(`Страница ${item.number}, позиция ${to + 1} из ${items.length}.`);
    (item.controls[to < from ? 0 : 1].disabled ? item.controls[to < from ? 1 : 0] : item.controls[to < from ? 0 : 1]).focus();
  }
  function invalidateThumbnail(item: Item) {
    if (session?.render?.item === item) session.render.abort.abort();
    release(item);
    item.failed = false;
    item.note.textContent = "Ожидает просмотра";
    if (session) void pump(session);
  }
  function make(number: number): Item {
    const card = document.createElement("li"), heading = document.createElement("label"), check = document.createElement("input");
    check.type = "checkbox";
    check.checked = true;
    check.setAttribute("aria-label", `Выбрать страницу ${number}`);
    heading.append(check, `Страница ${number}`);
    const preview = document.createElement("div"), canvas = document.createElement("canvas"), note = document.createElement("span");
    preview.className = "pdf-thumbnail";
    canvas.width = canvas.height = 0;
    canvas.setAttribute("aria-label", `Миниатюра страницы ${number}`);
    note.className = "thumbnail-note";
    note.textContent = "Ожидает просмотра";
    preview.append(canvas, note);
    const actions = document.createElement("div");
    actions.className = "visual-page-actions";
    const item: Item = { number, turns: 0, selected: true, card, check, canvas, note, controls: [], failed: false };
    function action(text: string, label: string, callback: () => void) {
      const button = document.createElement("button");
      button.type = "button"; button.className = "soft"; button.textContent = text;
      button.setAttribute("aria-label", `${label} — страница ${number}`);
      button.onclick = callback;
      item.controls.push(button);
      actions.append(button);
    }
    action("↑", "Выше", () => move(item, items.indexOf(item) - 1));
    action("↓", "Ниже", () => move(item, items.indexOf(item) + 1));
    action("↻", "Повернуть", () => {
      if (busy) return;
      item.turns = (item.turns + 1) % 4;
      invalidateThumbnail(item);
      update(`Страница ${number}, добавленный поворот ${item.turns * 90}°.`);
    });
    action("×", "Убрать", () => {
      if (busy) return;
      const index = items.indexOf(item);
      if (session?.render?.item === item) session.render.abort.abort();
      session?.observer.unobserve(card);
      session?.visible.delete(item);
      release(item); items.splice(index, 1); card.remove();
      update(`Страница ${number} убрана. Исходный PDF сохранён.`);
      (items[Math.min(index, items.length - 1)]?.controls[3] ?? restore).focus();
    });
    check.onchange = () => { item.selected = check.checked; update(`Выбрано ${selected().length} стр.`); };
    card.ondragstart = event => {
      if (busy || !event.dataTransfer) { event.preventDefault(); return; }
      dragged = item;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", String(number));
      card.classList.add("dragging");
    };
    card.ondragover = event => { if (dragged && dragged !== item && !busy) { event.preventDefault(); card.classList.add("drag-target"); } };
    card.ondragleave = () => card.classList.remove("drag-target");
    card.ondrop = event => {
      event.preventDefault(); card.classList.remove("drag-target");
      const source = dragged;
      dragged = undefined;
      if (source) { source.card.classList.remove("dragging"); move(source, items.indexOf(item)); }
    };
    card.ondragend = () => { dragged = undefined; for (const row of items) row.card.classList.remove("dragging", "drag-target"); };
    card.append(heading, preview, actions);
    return item;
  }
  async function pump(current: Session) {
    if (session !== current || current.busy) return;
    const item = [...current.visible].find(row => !row.failed && !row.canvas.dataset.ready);
    if (!item) return;
    current.busy = true;
    let scratch: HTMLCanvasElement | undefined;
    const request = new AbortController();
    current.render = { item, abort: request };
    try {
      if (!current.renderer) {
        const module = await import("./thumbnails");
        current.abort.signal.throwIfAborted();
        current.renderer = await module.openThumbnails(source!, current.abort.signal);
      }
      request.signal.throwIfAborted();
      item.note.textContent = "Открываем…";
      scratch = document.createElement("canvas");
      await current.renderer.render(item.number, item.turns, scratch, request.signal);
      if (session !== current || request.signal.aborted || !current.visible.has(item)) return;
      item.canvas.width = scratch.width; item.canvas.height = scratch.height;
      item.canvas.getContext("2d")!.drawImage(scratch, 0, 0);
      item.canvas.dataset.ready = "true";
      item.note.textContent = "";
    } catch {
      if (session !== current || request.signal.aborted) return;
      if (!current.renderer) {
        stop(); showError("Не удалось открыть миниатюры. Можно повторить просмотр или перейти к номерам и диапазонам.");
        return;
      }
      item.failed = true;
      item.note.textContent = "Миниатюра недоступна";
      showError("Не все миниатюры удалось показать. Проверьте сложные страницы после скачивания или используйте диапазоны.");
    } finally {
      if (scratch) scratch.width = scratch.height = 0;
      current.busy = false; current.render = undefined;
      if (session === current) void pump(current);
    }
  }
  function start() {
    if (!active || busy || !source || !root.isConnected || session) return;
    showError("");
    const current: Session = { abort: new AbortController(), visible: new Set(), busy: false,
      observer: new IntersectionObserver(entries => {
        if (session !== current) return;
        for (const entry of entries) {
          const item = items.find(row => row.card === entry.target);
          if (!item) continue;
          if (entry.isIntersecting) current.visible.add(item);
          else {
            current.visible.delete(item);
            if (current.render?.item === item) current.render.abort.abort();
            release(item);
            if (!item.failed) item.note.textContent = "Ожидает просмотра";
          }
        }
        void pump(current);
      }, { root: list, rootMargin: "160px" }) };
    session = current;
    for (const item of items) { item.failed = false; current.observer.observe(item.card); }
  }
  function rebuild() {
    stop();
    items = Array.from({ length: count }, (_, index) => make(index + 1));
    list.replaceChildren(...items.map(item => item.card));
    controls(); start();
  }
  all.onclick = () => { for (const item of items) item.selected = true; update(`Выбрано ${items.length} стр.`); };
  none.onclick = () => { for (const item of items) item.selected = false; update("Выбор страниц снят."); };
  restore.onclick = () => { rebuild(); update("Исходный список восстановлен."); };
  retry.onclick = () => { stop(); start(); };
  return {
    selected,
    setDocument(file?: File, pages = 0) {
      if (source === file && count === pages) return;
      stop(); source = file; count = pages; report("");
      rebuild(); panel.hidden = !active || !source;
    },
    setMode(value: boolean) {
      active = value; panel.hidden = !active || !source;
      if (active) start(); else stop();
    },
    setBusy(value: boolean) {
      if (busy === value) return;
      busy = value;
      if (busy) stop(); else start();
      controls();
    },
    activate() { start(); },
    suspend() { stop(); },
  };
}
