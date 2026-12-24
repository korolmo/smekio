import type { Send } from "./transfer";
import { prefs } from "./preferences";
document.documentElement.style.colorScheme = prefs.value.theme;
import "./shell.css";
import { route } from "./router";
import { registry, type Route, type Screen } from "./registry";
const host = document.querySelector("main")!;
const link = document.querySelector<HTMLAnchorElement>("header a")!;
const notice = document.getElementById("notice")!;
const screens = new Map<Route, Screen>();
let active: Screen | undefined;
let generation = 0,
  sequence = 0;
let pending: AbortController | undefined;
const back = document.createElement("a");
back.hidden = true;
link.after(back);
const origins = new Map<
  number,
  { from: number; id: Route; button: WeakRef<HTMLElement>; y: number }
>();
let entry = 0;
function reset() {
  pending?.abort();
  pending = undefined;
  host.inert = false;
}
function navigate(id: Route, source?: HTMLElement) {
  const n = ++sequence;
  if (source) origins.set(n, { from: entry, id: route(), button: new WeakRef(source), y: scrollY });
  history.pushState({ n }, "", "#/" + id);
  return show();
}
export const send: Send = async (input, signal) => {
  if (signal.aborted || pending) return "stale";
  const source = document.activeElement as HTMLElement;
  const controller = (pending = new AbortController());
  const stop = () => controller.abort();
  signal.addEventListener("abort", stop, { once: true });
  notice.hidden = false;
  notice.innerHTML = "Подготавливаем передачу… <button>Отмена</button>";
  notice.querySelector("button")!.onclick = () => {
    stop();
    reset();
    notice.hidden = true;
  };
  host.inert = true;
  try {
    const id = input.to as Route;
    const target: Screen = screens.get(id) ?? (await registry[id]());
    if (controller.signal.aborted) {
      if (!screens.has(id)) target.dispose();
      return "stale";
    }
    screens.set(id, target);
    const outcome = await target.receive!(input, controller.signal);
    if (controller.signal.aborted) return "stale";
    if (outcome === "accepted") {
      await navigate(id, source);
    } else {
      notice.textContent = "Передача отменена. Исходные файлы сохранены.";
    }
    return outcome;
  } catch (error) {
    if (controller.signal.aborted) return "stale";
    notice.textContent = (error as Error).message + " Исходные файлы сохранены.";
    return "invalid";
  } finally {
    signal.removeEventListener("abort", stop);
    if (pending === controller) reset();
  }
};
export async function show(): Promise<Screen | undefined> {
  reset();
  const ticket = ++generation;
  const previous = origins.get(entry);
  entry = history.state?.n ?? 0;
  sequence = Math.max(sequence, entry);
  const origin = origins.get(entry);
  back.hidden = !origin;
  if (origin) {
    back.href = "#/" + origin.id;
    back.textContent = origin.id === "scanner" ? "Вернуться к сканеру"
      : origin.id === "compress" ? "Вернуться к сжатию" : "Вернуться к замерам";
  }
  notice.hidden = true;
  const id = route();
  active?.suspend();
  active = undefined;
  try {
    const screen = screens.get(id) ?? (await registry[id]());
    if (ticket !== generation) {
      if (!screens.has(id)) screen.dispose();
      return;
    }
    screens.set(id, screen);
    active = screen;
    screen.activate(host);
    link.closest("header")!.hidden = id === "tools";
    if (id !== "tools")
      prefs.update({ recent: [id, ...prefs.value.recent.filter((x) => x !== id)] });
    const title = host.querySelector("h1")!;
    title.tabIndex = -1;
    document.title = "Смекио · " + title.textContent;
    const button = previous?.from === entry ? previous.button.deref() : undefined;
    if (button?.isConnected && button.getClientRects().length) {
      window.scrollTo(0, previous!.y);
      button.focus({ preventScroll: true });
    } else {
      window.scrollTo(0, 0);
      title.focus({ preventScroll: true });
    }
    return screen;
  } catch {
    if (ticket !== generation) return;
    notice.hidden = false;
    notice.innerHTML =
      'Не удалось открыть инструмент. <button>Повторить</button> <a href="#/tools">Все инструменты</a>';
    notice.querySelector("button")!.onclick = () => void show();
  }
}
window.addEventListener("hashchange", show);
window.addEventListener("pagehide", (e) => {
  reset();
  ++generation;
  active?.suspend();
  active = undefined;
  if (!e.persisted) {
    for (const screen of screens.values()) screen.dispose();
    screens.clear();
  }
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted) void show();
});

document.getElementById("clear-session")!.onclick = () => {
  if (!confirm("Удалить все фото, разметку и результаты в этой вкладке? Настройки останутся."))
    return;
  for (const screen of screens.values()) screen.dispose();
  screens.clear();
  origins.clear();
  active = undefined;
  void show();
};

document.addEventListener("click", (event) => {
  if (
    event.defaultPrevented ||
    event.button ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  const a = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#/"]');
  if (!a || a.target || a.download) return;
  event.preventDefault();
  if (a === back) {
    history.back();
    return;
  }
  history.pushState({ n: ++sequence }, "", a.hash);
  void show();
});
