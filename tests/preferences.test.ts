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

test("все тринадцать ID восстанавливаются, каталог и неизвестные значения отбрасываются", () => {
  const expected = ["measure", "compress", "photo-pdf", "resize", "hide", "scanner", "pdf-merge", "pdf-split", "pdf-compress", "requirements", "ocr", "remove-bg", "products"];
  const raw = [...expected, "tools", "toString", "__proto__", null, 2, "measure"];
  const p = preferences({ getItem: () => JSON.stringify({ favorites: raw, recent: raw }), setItem() {} });
  expect(p.value.favorites).toEqual(expected);
  expect(p.value.recent).toEqual(expected);
});
