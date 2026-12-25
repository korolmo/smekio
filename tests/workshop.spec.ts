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
