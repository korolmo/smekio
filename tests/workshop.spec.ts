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
  await page.getByRole("button", { name: "Пример", exact: true }).click();
  await expect(page.locator("#label")).toContainText("пример");
  await expect(page.locator("#own")).toHaveAttribute("href", "#/resize");
  await expect(page.locator("input[type=file]")).toHaveCount(0);
  await page.locator(".action").click();
  await expect(page.locator("h2")).toContainText("1200 × 800");
  await search.fill("Скрыть");
  await expect(page.locator("article:visible a")).toHaveAttribute("href", "#/hide");
  await page.getByRole("button", { name: "Пример", exact: true }).click();
  await expect(page.locator("#own")).toHaveAttribute("href", "#/hide");
  await page.locator(".action").click();
  await expect(page.locator("h2")).toContainText("Номер скрыт");
  await expect(page.locator("input[type=file]")).toHaveCount(0);
});
test("избранное, недавние и отключение лисёнка переживают перезагрузку", async ({ page }) => {
  await page.goto("/#/tools");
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

test("главная содержит все восемь названных инструментов, избранное и история сохраняют каждый", async ({ page }) => {
  const tools = [
    ["#/compress", "Сжать фото"],
    ["#/measure", "Размеры на фото"],
    ["#/photo-pdf", "Фото в PDF"],
    ["#/resize", "Изменить размер и формат"],
    ["#/hide", "Скрыть данные"],
    ["#/scanner", "Сканер"],
    ["#/pdf-merge", "Объединить PDF"],
    ["#/pdf-split", "Разделить PDF"],
  ];
  await page.goto("/");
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
  await expect.poll(() => links.evaluateAll(elements => elements.filter(a => !a.closest("article")!.hidden).sort((a,b) => Number((a.closest("article") as HTMLElement).style.order) - Number((b.closest("article") as HTMLElement).style.order)).map(a => a.getAttribute("href")))).toEqual(tools.map(([href]) => href).reverse());
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("smekio.preferences.v1")!).recent)).toEqual(tools.map(([href]) => href.slice(2)).reverse());
});

test("готовые PDF находятся в Документах по имени и запросу", async ({ page }) => {
  await page.goto("/#/tools");
  await page.getByRole("button", { name: "Документы", exact: true }).click();
  await expect(page.locator("article:visible")).toHaveCount(4);
  await page.getByRole("searchbox").fill("объединить pdf");
  await expect(page.locator("article:visible a")).toHaveAttribute("href", "#/pdf-merge");
  await page.getByRole("searchbox").fill("разделить pdf");
  await expect(page.locator("article:visible a")).toHaveAttribute("href", "#/pdf-split");
  await page.getByRole("button", { name: "Пример", exact: true }).click();
  await page.locator(".action").click();
  await expect(page.locator("h2")).toContainText("4 страницы");
});

test("поиск понимает фразы и сохраняет выбранную категорию", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("searchbox");
  const results = page.locator("article:visible a");
  for (const [q, id] of [
    ["Сжать до 500 КБ", "compress"], ["500кб", "compress"], ["для анкеты", "compress"],
    ["Склеить ПДФ", "pdf-merge"], ["вытащить страницы", "pdf-split"],
    ["замазать номер", "hide"], ["1200px", "resize"],
    ["Сжать фото до 1,5 МБ", "compress"], ["250KB", "compress"], ["2048 пикселей", "resize"],
  ]) {
    await search.fill(q);
    await expect(results, q).toHaveAttribute("href", "#/" + id);
  }
  await search.clear();
  const documents = page.getByRole("button", { name: "Документы", exact: true });
  await documents.click();
  await search.fill("500 кб");
  await expect(results).toHaveCount(0);
  await expect(documents).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Показать все инструменты" }).click();
  await expect(results).toHaveCount(8);
  await expect(search).toBeFocused();
});

test("из примера можно вернуться к карточке или открыть инструмент с клавиатуры", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Документы", exact: true }).click();
  const demo = page.getByRole("article", { name: "Разделить PDF" }).getByRole("button", { name: "Пример" });
  await demo.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 2 })).toBeFocused();
  await page.getByRole("button", { name: "К карточке" }).press("Enter");
  await expect(demo).toBeFocused();
  await expect(page.locator("article:visible")).toHaveCount(4);
  await demo.press("Enter");
  await page.locator(".action").press("Enter");
  await expect(page.locator("#label")).toHaveText("Результат примера");
  await expect(page.locator("#own")).toBeVisible();
  await page.locator("#own").press("Enter");
  await expect(page).toHaveURL(/#\/pdf-split$/);
  await expect(page.locator("#choose")).toBeVisible();
});

test("восемь карточек укладываются в сетку, кнопки доступны в обеих темах", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("article")).toHaveCount(8);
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
        reachable: cards.every(c => [...c.querySelectorAll("button, a")].every(el => {
          const r = el.getBoundingClientRect();
          return r.width >= 44 && r.height >= 44 &&
            el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        })),
      };
    });
    expect(layout.overflow, String(width)).toBe(false);
    expect(new Set(layout.tops).size).toBe(width >= 768 ? 2 : 4);
    if (width === 1440) expect(layout.actionBottom).toBeLessThanOrEqual(900);
    if (width === 390) expect(layout.tops[7]).toBeLessThan(823);
    expect(layout.reachable, String(width)).toBe(true);
  }
});
