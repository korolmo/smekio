import { test, expect } from "./browser";
test("поиск разделяет байты и пиксели, примеры не открывают файлы", async ({ page }) => {
  await page.goto("/#/tools");
  const search = page.getByRole("searchbox");
  await expect(search).toBeVisible();
  await search.fill("500 КБ");
  await expect(page.locator("article:visible")).toHaveCount(1);
  await expect(page.locator("article:visible")).toContainText("Сжать фото");
  await search.fill("1200 пикселей");
  await expect(page.locator("article:visible")).toHaveCount(1);
  await expect(page.locator("article:visible a")).toHaveAttribute("href", "#/resize");
  await page.getByRole("button", { name: /^Пример — Изменить размер/ }).click();
  await expect(page.locator("#label")).toContainText("пример");
  await expect(page.locator("#own")).toHaveAttribute("href", "#/resize");
  await expect(page.locator("input[type=file]")).toHaveCount(0);
  await page.locator(".action").click();
  await expect(page.locator(".copy h2")).toContainText("1200 × 800");
  await search.fill("Скрыть");
  await expect(page.locator("article:visible a")).toHaveAttribute("href", "#/hide");
  await page.getByRole("button", { name: "Пример — Скрыть данные" }).click();
  await expect(page.locator("#own")).toHaveAttribute("href", "#/hide");
  await page.locator(".action").click();
  await expect(page.locator(".copy h2")).toContainText("Номер скрыт");
  await expect(page.locator("input[type=file]")).toHaveCount(0);
});
test("избранное, недавние и отключение лисёнка переживают перезагрузку", async ({ page }) => {
  await page.goto("/#/tools");
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
  await page.getByLabel("В избранное — Размеры на фото").click();
  await page.locator("summary").click();
  await page.locator("#fox").uncheck();
  await page.locator("#theme").selectOption("dark");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Размеры на фото", exact: true }).click();
  await expect(page.locator("#start")).toBeVisible();
  const images: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("kind")) images.push(r.url());
  });
  await page.goBack();
  await page.reload();
  await page.locator("#favorites").click();
  await expect(page.locator("article:visible")).toHaveCount(1);
  await page.locator("#recent").click();
  await expect(page.locator("article:visible")).toContainText("Размеры на фото");
  await expect(page.locator(".fox")).toBeHidden();
  expect(images).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.style.colorScheme)).toBe("dark");
});

test("главная содержит все тринадцать названных инструментов, избранное и история сохраняют каждый", async ({ page }) => {
  const tools = [
    ["#/compress", "Сжать фото"],
    ["#/measure", "Размеры на фото"],
    ["#/photo-pdf", "Фото в PDF"],
    ["#/resize", "Изменить размер и формат"],
    ["#/hide", "Скрыть данные"],
    ["#/scanner", "Сканер"],
    ["#/pdf-merge", "Объединить PDF"],
    ["#/pdf-split", "Разделить PDF"],
    ["#/pdf-compress", "Сжать PDF"],
    ["#/requirements", "Фото по требованиям"],
    ["#/ocr", "Распознать текст"],
    ["#/remove-bg", "Убрать фон"],
    ["#/products", "Фото товаров"],
  ];
  await page.goto("/");
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Все инструменты");
  const links = page.locator("article a");
  const pairs = () => links.evaluateAll(elements => elements.map(a => [a.getAttribute("href"), a.getAttribute("aria-label")]));
  await expect.poll(pairs).toEqual(tools);
  for (const [href, title] of tools) {
    await page.getByLabel("В избранное — " + title).click();
    await page.getByRole("link", { name: title, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(href + "$"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await page.getByRole("link", { name: "Все инструменты" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Все инструменты");
  }
  await page.reload();
  await page.locator("#favorites").click();
  await expect.poll(() => links.evaluateAll(elements => elements.filter(a => !a.closest("article")!.hidden).map(a => a.getAttribute("href")))).toEqual(tools.map(([href]) => href));
  await page.locator("#recent").click();
  await expect.poll(pairs).toEqual([...tools].reverse());
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("smekio.preferences.v1")!).recent)).toEqual(tools.map(([href]) => href.slice(2)).reverse());
});

test("готовые PDF находятся в Документах по имени и запросу", async ({ page }) => {
  await page.goto("/#/tools");
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
  await page.getByRole("button", { name: "Документы", exact: true }).click();
  await expect(page.locator("article:visible")).toHaveCount(6);
  await page.getByRole("searchbox").fill("объединить pdf");
  await expect(page.locator("article:visible a")).toHaveAttribute("href", "#/pdf-merge");
  await page.getByRole("searchbox").fill("разделить pdf");
  await expect(page.locator("article:visible a")).toHaveAttribute("href", "#/pdf-split");
  await page.getByRole("button", { name: "Пример — Разделить PDF" }).click();
  await page.locator(".action").click();
  await expect(page.locator(".copy h2")).toContainText("4 страницы");
});

test("поиск понимает фразы и сохраняет выбранную категорию", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("searchbox");
  const results = page.locator("article:visible a");
  for (const [q, id] of [
    ["Сжать до 500 КБ", "compress"], ["500кб", "compress"], ["для анкеты", "compress"],
    ["Склеить ПДФ", "pdf-merge"], ["вытащить страницы", "pdf-split"], ["Сжать PDF до 2 МБ", "pdf-compress"],
    ["замазать номер", "hide"], ["1200px", "resize"],
    ["Сжать фото до 1,5 МБ", "compress"], ["250KB", "compress"], ["2048 пикселей", "resize"],
  ]) {
    await search.fill(q);
    await expect(results, q).toHaveAttribute("href", "#/" + id);
  }
  await search.clear();
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
  const documents = page.getByRole("button", { name: "Документы", exact: true });
  await documents.click();
  await search.fill("500 кб");
  await expect(results).toHaveCount(0);
  await expect(documents).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Показать все инструменты" }).click();
  await expect(results).toHaveCount(13);
  await expect(search).toBeFocused();
});

test("из примера можно вернуться к карточке или открыть инструмент с клавиатуры", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
  await page.getByRole("button", { name: "Документы", exact: true }).click();
  const demo = page.getByRole("article", { name: "Разделить PDF" }).getByRole("button", { name: "Пример" });
  await demo.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 2 })).toBeFocused();
  await page.getByRole("button", { name: "К карточке" }).press("Enter");
  await expect(demo).toBeFocused();
  await expect(page.locator("article:visible")).toHaveCount(6);
  await demo.press("Enter");
  await page.locator(".action").press("Enter");
  await expect(page.locator("#label")).toHaveText("Результат примера");
  await expect(page.locator("#own")).toBeVisible();
  await page.locator("#own").press("Enter");
  await expect(page).toHaveURL(/#\/pdf-split$/);
  await expect(page.locator("#choose")).toBeVisible();
});

test("тринадцать карточек укладываются в сетку, кнопки доступны в обеих темах", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
  await expect(page.locator("article")).toHaveCount(13);
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: width === 768 || width === 390 ? "dark" : "light", reducedMotion: "reduce" });
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => {
      const cards = [...document.querySelectorAll("article")];
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        tops: cards.map(c => Math.round(c.getBoundingClientRect().top)),
        actionBottom: document.querySelector("#own")!.getBoundingClientRect().bottom,
        labelsFit: cards.every(card => {
          const box = card.getBoundingClientRect();
          const controls = [...card.querySelectorAll("button")].map(button => button.getBoundingClientRect());
          return [...card.querySelectorAll(".task b, .task small")].every(label => {
            const r = label.getBoundingClientRect();
            return r.x >= box.x && r.right <= box.right && r.bottom <= box.bottom &&
              controls.every(button => r.top >= button.bottom || r.bottom <= button.top || r.right <= button.left || r.left >= button.right);
          });
        }),
        reachable: cards.every(c => [...c.querySelectorAll("button, a")].every(el => {
          const r = el.getBoundingClientRect();
          return r.width >= 44 && r.height >= 44;
        })),
      };
    });
    expect(layout.overflow, String(width)).toBe(false);
    expect(new Set(layout.tops).size).toBe(width >= 1250 ? 2 : width >= 768 ? 4 : 7);
    if (width === 1440) {
      expect(layout.actionBottom).toBeLessThanOrEqual(900);
      expect(layout.tops.slice(0, 7).every(top => top === layout.tops[0])).toBe(true);
      expect(layout.tops.slice(7).every(top => top === layout.tops[7])).toBe(true);
    }
    expect(layout.labelsFit, String(width)).toBe(true);
    if (width === 390) expect(layout.tops[7]).toBeLessThan(823);
    expect(layout.reachable, String(width)).toBe(true);
    for (const control of await page.locator("article button, article a").all()) {
      await control.evaluate(el => el.scrollIntoView({ block: "center", inline: "nearest" }));
      await expect(control).toBeInViewport({ ratio: 1 });
      expect(await control.evaluate(el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })).toBe(true);
    }
    await page.evaluate(() => scrollTo(0, 0));
  }
});

test("главная показывает два направления, быстрые действия и раскрытие", async ({ page }) => {
  await page.goto("/#/tools");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Что хотите сделать?");
  const photo = page.getByRole("region", { name: "Фото", exact: true });
  const docs = page.getByRole("region", { name: "Документы", exact: true });
  await expect(photo.getByRole("link")).toHaveCount(2);
  await expect(docs.getByRole("link")).toHaveCount(2);
  await expect(photo.getByRole("link", { name: "Сжать фото" })).toHaveAttribute("href", "#/compress");
  await expect(photo.getByRole("link", { name: "Убрать фон" })).toHaveAttribute("href", "#/remove-bg");
  await expect(docs.getByRole("link", { name: "Сканировать" })).toHaveAttribute("href", "#/scanner");
  await expect(docs.getByRole("link", { name: "Собрать PDF" })).toHaveAttribute("href", "#/photo-pdf");
  await photo.getByRole("button", { name: "Ещё действия · 5" }).press("Enter");
  await expect(photo.getByRole("link")).toHaveCount(7);
  await docs.getByRole("button", { name: "Ещё действия · 4" }).press("Enter");
  await expect(docs.getByRole("link")).toHaveCount(6);
  expect(await photo.getByRole("link").evaluateAll(links => links.map(link => link.getAttribute("href")))).toEqual([
    "#/compress", "#/remove-bg", "#/requirements", "#/resize", "#/products", "#/hide", "#/measure",
  ]);
  expect(await docs.getByRole("link").evaluateAll(links => links.map(link => link.getAttribute("href")))).toEqual([
    "#/scanner", "#/photo-pdf", "#/pdf-merge", "#/pdf-split", "#/pdf-compress", "#/ocr",
  ]);
  await page.setViewportSize({ width: 320, height: 480 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await photo.getByRole("link", { name: "Размеры на фото" }).click();
  await expect(page).toHaveURL(/#\/measure$/);
  await page.goBack();
  await expect(photo.getByRole("link", { name: "Размеры на фото" })).toBeVisible();
  await expect(photo.getByRole("link", { name: "Размеры на фото" })).toBeFocused();
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
  await expect(page.getByRole("article")).toHaveCount(13);
  await page.getByRole("button", { name: "К направлениям" }).click();
  await expect(photo).toBeVisible();
});

test("главная на 320 px возвращает видимый фокус и скрывает персонажей", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto("/");
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveCSS("font-size", "28px");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    for (const control of await page.locator(".directions a:visible, .directions button:visible").all()) {
      const box = (await control.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  }
  await page.getByLabel("Настройки").press("Enter");
  await page.getByRole("checkbox").uncheck();
  await page.keyboard.press("Escape");
  await expect(page.locator(".direction-art:visible")).toHaveCount(0);
  await page.getByRole("button", { name: "Все 13 инструментов" }).press("Enter");
  await page.getByRole("button", { name: "К направлениям" }).press("Enter");
  await expect(title).toBeFocused();
  await expect(title).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Tab");
  if (browserName === "webkit") {
    await expect(page.getByRole("button", { name: "Ещё действия · 5" })).toBeFocused();
  } else {
    await expect(page.getByRole("link", { name: "Сжать фото", exact: true })).toBeFocused();
  }
  expect(await page.evaluate(() => {
    const ids = [...document.querySelectorAll("[id]")].map(el => el.id);
    return new Set(ids).size === ids.length;
  })).toBe(true);
});

test("ссылка при возврате остаётся в видимой области после смены ширины", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const docs = page.getByRole("region", { name: "Документы", exact: true });
  await docs.getByRole("button", { name: "Ещё действия · 4" }).click();
  const link = docs.getByRole("link", { name: "Распознать текст" });
  await link.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Распознать текст");
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goBack();
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport({ ratio: 1 });
});
