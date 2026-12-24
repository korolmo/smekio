import { test, expect } from "vitest";
import { preferences } from "../src/app/preferences";
test("только проверенные идентификаторы и настройки, доступ без хранилища", () => {
  const defaults = { theme: "light dark", fox: true, favorites: [], recent: [] };
  for (const json of [
    "{",
    "null",
    JSON.stringify({ theme: "url(x)", fox: 4, recent: ["a.png"], favorites: ["a.png"] }),
  ]) {
    const p = preferences({
      getItem: () => json,
      setItem() {
        throw Error();
      },
    });
    expect(p.value).toEqual(defaults);
    p.update({ fox: false });
    expect(p.value.fox).toBe(false);
  }
});
