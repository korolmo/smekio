export const ids = ["measure", "compress", "photo-pdf", "resize", "hide"] as const;
export type Id = (typeof ids)[number];
type Settings = {
  theme: "light dark" | "light" | "dark";
  fox: boolean;
  favorites: Id[];
  recent: Id[];
};
const key = "smekio.preferences.v1";
export function preferences(storage?: Pick<Storage, "getItem" | "setItem">) {
  let initial: Partial<Settings> = {};
  try {
    storage ??= localStorage;
    initial = JSON.parse(storage.getItem(key) ?? "{}") ?? {};
  } catch {}
  function valid(list: unknown) {
    return Array.isArray(list)
      ? Array.from(new Set<Id>(list.filter((id) => ids.includes(id))))
      : [];
  }
  const value: Settings = {
    theme: initial.theme === "dark" || initial.theme === "light" ? initial.theme : "light dark",
    fox: typeof initial.fox === "boolean" ? initial.fox : true,
    favorites: valid(initial.favorites),
    recent: valid(initial.recent).filter((id) => id !== "resize" && id !== "hide"),
  };
  function update(changes: Partial<Settings>) {
    Object.assign(value, changes);
    try {
      storage?.setItem(key, JSON.stringify(value));
    } catch {}
  }
  return { value, update };
}
export const prefs = preferences();
