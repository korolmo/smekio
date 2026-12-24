import { registry, type Route } from "./registry";
export function route(): Route {
  if (!location.hash)
    return import.meta.env.DEV && window.parent !== window && location.hostname === "127.0.0.1"
      ? "measure"
      : "tools";
  const id = location.hash.slice(2);
  if (location.hash.startsWith("#/") && Object.hasOwn(registry, id)) return id as Route;
  history.replaceState(null, "", "#/tools");
  const notice = document.getElementById("notice")!;
  notice.hidden = false;
  notice.textContent = "Этот инструмент пока недоступен. Выберите другой.";
  return "tools";
}
