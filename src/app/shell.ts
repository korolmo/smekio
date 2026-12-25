import { parseRequirements, type Requirements } from "../tools/requirements/conditions";
import type { Send } from "./transfer";
import { prefs } from "./preferences";
document.documentElement.style.colorScheme = prefs.value.theme;
import "./shell.css";
import { route } from "./router";
import { isTool, registry, type Route, type Screen } from "./registry";
import { taskNavigation, photoTasks, samePhotoDraft, type PhotoDraft, type PhotoTaskId } from "./photo-task";
const host = document.querySelector("main")!;
const link = document.querySelector<HTMLAnchorElement>("header a")!;
const notice = document.getElementById("notice")!;
const screens = new Map<Route, Screen>();
let active: Screen | undefined;
let lastPhotoDraft: PhotoDraft | undefined;
export function forgetPhoto(file: File) {
  if (lastPhotoDraft?.file === file) lastPhotoDraft = undefined;
  for (const screen of screens.values()) {
    if (screen !== active && screen.photoTask?.current()?.file === file) screen.photoTask.discard();
  }
}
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
  return show(undefined, undefined, false, true);
}
export const send: Send = async (input, signal, source = document.activeElement as HTMLElement) => {
  if (signal.aborted || pending) return "stale";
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
    const id = input.to;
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
    if (pending === controller) {
      if (controller.signal.aborted) notice.hidden = true;
      reset();
    }
  }
};
export async function show(searchLimit?: number, requirements?: Requirements, taskSwitch = false, handoff = false): Promise<Screen | undefined> {
  reset();
  const ticket = ++generation;
  const previous = origins.get(entry);
  entry = history.state?.n ?? 0;
  sequence = Math.max(sequence, entry);
  const origin = origins.get(entry);
  back.hidden = !origin || origin.id === "tools";
  if (origin && origin.id !== "tools") {
    back.href = "#/" + origin.id;
    back.textContent = origin.id === "scanner" ? "Вернуться к сканеру"
      : origin.id === "compress" || origin.id === "compress-series" ? "Вернуться к сжатию"
      : origin.id === "remove-bg" ? "Вернуться к удалению фона"
      : origin.id === "hide" ? "Вернуться к скрытию данных" : "Вернуться к замерам";
  }
  notice.hidden = true;
  const id = route();
  const outgoing = active?.photoTask?.current();
  if (outgoing) lastPhotoDraft = outgoing;
  else if (active?.photoTask && !active.photoTask.isSeries?.()) lastPhotoDraft = undefined;
  active?.suspend();
  active = undefined;
  try {
    // A series opened by the legacy entry remains accessible in its own task.
    if (taskSwitch && (id === "compress" || id === "compress-series") && screens.get("compress")?.photoTask?.isSeries?.() && !screens.has("compress-series")) {
      screens.set("compress-series", screens.get("compress")!);
      screens.delete("compress");
    }
    const existing = screens.get(id);
    const screen: Screen = existing ?? (await registry[id]());
    if (ticket !== generation) {
      if (!screens.has(id)) screen.dispose();
      return;
    }
    const draft = !handoff && screen.photoTask && !screen.photoTask.isSeries?.() ? lastPhotoDraft : undefined;
    const targetDraft = screen.photoTask?.current();
    const adopt = !!draft && (!targetDraft || (targetDraft.file === draft.file
      ? !samePhotoDraft(draft, targetDraft)
      : taskSwitch && confirm("Открыть этот снимок в выбранной задаче? Предыдущая копия этой задачи будет заменена.")));
    function offer(message: string, apply: () => void) {
      notice.hidden = false;
      notice.textContent = message + " ";
      const button = document.createElement("button");
      button.textContent = "Применить условия запроса";
      button.disabled = adopt;
      button.onclick = () => {
        if (active !== screen) return;
        apply();
        notice.hidden = true;
        host.querySelector("h1")?.focus();
      };
      notice.append(button);
    }
    if ((id === "compress" || id === "pdf-compress") && searchLimit !== undefined) {
      if (!existing && !adopt) screen.setSearchLimit?.(searchLimit);
      else {
        const message = `Запрос: до ${searchLimit} КБ. Сохранены настройки открытого сжатия. При необходимости измените лимит вручную.`;
        if (id === "compress") offer(message, () => screen.setSearchLimit?.(searchLimit));
        else { notice.hidden = false; notice.textContent = message; }
      }
    }
    if (id === "requirements" && requirements) {
      if (!existing && !adopt) screen.setSearchRequirements?.(requirements);
      else {
        offer("Сохранены открытые требования. Новые условия запроса можно задать вручную: " + requirements.kind.toUpperCase() + " " + requirements.w + "×" + requirements.h + " до " + requirements.kb + " КБ.",
          () => screen.setSearchRequirements?.(requirements));
      }
    }
    screens.set(id, screen);
    active = screen;
    screen.activate(host);
    if (screen.photoTask && (Object.hasOwn(photoTasks, id) || id === "compress-series")) {
      const nav = taskNavigation(screen.photoTask.isSeries?.() ? "compress-series" : id as PhotoTaskId);
      host.prepend(nav);
    }
    if (adopt && draft) await screen.photoTask!.adopt(draft);
    if (ticket !== generation) return;
    const applySearch = notice.querySelector("button");
    if (applySearch) applySearch.disabled = false;
    link.closest("header")!.hidden = id === "tools";
    if (isTool(id))
      prefs.update({ recent: [id, ...prefs.value.recent.filter((x) => x !== id)] });
    const title = host.querySelector("h1")!;
    title.tabIndex = -1;
    document.title = "Смекио · " + title.textContent;
    const button = previous && (previous.from === entry || (id === "tools" && previous.id === "tools")) ? previous.button.deref() : undefined;
    if (button?.isConnected && button.getClientRects().length) {
      window.scrollTo(0, previous!.y);
      button.focus({ preventScroll: true });
      if (previous!.id === "tools") {
        const bounds = button.getBoundingClientRect();
        if (bounds.top < 6 || bounds.bottom > innerHeight - 6) {
          button.scrollIntoView({ block: "center", inline: "nearest" });
        }
      }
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
window.addEventListener("hashchange", () => void show());
window.addEventListener("pagehide", (e) => {
  reset();
  ++generation;
  active?.suspend();
  active = undefined;
  if (!e.persisted) {
    for (const screen of screens.values()) screen.dispose();
    screens.clear();
    lastPhotoDraft = undefined;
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
  lastPhotoDraft = undefined;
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
  const n = ++sequence;
  if (route() === "tools" && a.hash !== "#/tools") {
    origins.set(n, { from: entry, id: "tools", button: new WeakRef(a), y: scrollY });
  }
  history.pushState({ n }, "", a.hash);
  const kb = a.dataset.searchLimit;
  void show(kb === undefined ? undefined : Number(kb), parseRequirements(a.dataset.requirements ?? ""), !!a.dataset.photoTask);
});
