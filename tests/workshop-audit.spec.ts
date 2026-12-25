import { test, expect } from "./browser";

test("бытовые запросы ведут к нужной задаче и её примеру", async ({ page }) => {
  await page.goto("/#/tools");
  const search = page.getByRole("searchbox");
  for (const [query, tool] of [
    ["уменьшить размер фото до 300 кб", "compress"],
    ["уменьшить вес фотографии", "compress"],
    ["подписать размеры на фото", "measure"],
    ["объединить фото в один пдф", "photo-pdf"],
    ["jpg в pdf", "photo-pdf"],
    ["изменить размер фото", "resize"],
    ["уменьшить фото до 800 пикселей", "resize"],
    ["png в jpg", "resize"],
    ["замазать лицо на фото", "hide"],
    ["отсканировать документ", "scanner"],
    ["объединить два пдф в один", "pdf-merge"],
    ["извлечь страницу из pdf", "pdf-split"],
    ["разбить пдф на страницы", "pdf-split"],
    ["скрыть номер машины на фото", "hide"],
    ["фото в один файл", "photo-pdf"],
    ["перевести jpeg в png", "resize"],
    ["фото 800×600", "resize"],
  ]) {
    await search.fill(query);
    const links = await page.getByRole("article").getByRole("link").evaluateAll(
      items => items.map(link => link.getAttribute("href")),
    );
    expect.soft(links, query).toEqual(["#/" + tool]);
    if (links.length === 1) await expect(page.locator("#own"), query).toHaveAttribute("href", "#/" + tool);
    await expect(search).toBeFocused();
  }
});

test("недавние идут от последнего открытия и на экране, и с клавиатуры", async ({ page }) => {
  await page.goto("/");
  for (const name of ["Сжать фото", "Разделить PDF"]) {
    await page.getByRole("link", { name, exact: true }).press("Enter");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await page.getByRole("link", { name: "Все инструменты" }).press("Enter");
  }
  await page.getByRole("button", { name: "Недавние" }).press("Enter");
  const newest = page.getByRole("link", { name: "Разделить PDF" });
  const older = page.getByRole("link", { name: "Сжать фото" });
  expect((await newest.boundingBox())!.x).toBeLessThan((await older.boundingBox())!.x);
  await page.getByRole("button", { name: "Документы" }).press("Tab");
  // WebKit при обычном Tab пропускает ссылки и начинает с кнопки примера.
  await expect(page.locator("article:focus-within")).toHaveAccessibleName("Разделить PDF");
  await page.getByRole("button", { name: "Все", exact: true }).press("Enter");
  await expect(page.getByRole("article").first()).toHaveAccessibleName("Сжать фото");
});

test("удаление избранного переводит фокус на оставшуюся звезду или на сброс", async ({ page }) => {
  await page.goto("/");
  const first = page.getByRole("button", { name: "В избранное — Сжать фото" });
  const last = page.getByRole("button", { name: "В избранное — Сканер" });
  await first.press("Space");
  await last.press("Space");
  await page.getByRole("button", { name: "Избранное", exact: true }).press("Enter");
  await first.press("Space");
  await expect(last).toBeFocused();
  await expect(page.locator("#own")).toHaveAttribute("href", "#/scanner");
  await last.press("Space");
  const reset = page.getByRole("button", { name: "Показать все инструменты" });
  await expect(reset).toBeFocused();
  await reset.press("Enter");
  await expect(page.getByRole("searchbox")).toBeFocused();
  await expect(page.getByRole("article")).toHaveCount(8);
});

test("выдача сообщает о совпадениях, скрывает чужой пример и сохраняет фокус", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("searchbox");
  await page.getByRole("button", { name: "Документы" }).press("Enter");
  await search.fill("pdf");
  await expect(page.getByRole("status")).toContainText("4");
  await search.fill("склеить");
  await expect(page.getByRole("status")).toContainText("Объединить PDF");
  await search.fill("сжать pdf");
  await expect(page.getByRole("status")).toContainText("Ничего не найдено");
  await expect(page.getByRole("region", { name: "Пример работы" })).toHaveCount(0);
  await expect(search).toBeFocused();
  await search.fill("склеить");
  await page.getByRole("article").getByRole("link").press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Объединить PDF");
  await page.getByRole("link", { name: "Все инструменты" }).press("Enter");
  await expect(search).toHaveValue("склеить");
  await expect(page.getByRole("button", { name: "Документы" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("article")).toHaveCount(1);
});

test("на 320 px без лисёнка все примеры различимы и возвращают фокус к своей кнопке", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/");
  const settings = page.getByLabel("Настройки");
  await settings.press("Enter");
  const fox = page.getByRole("checkbox");
  await expect(fox).toBeInViewport({ ratio: 1 });
  await fox.press("Space");
  await page.keyboard.press("Escape");
  await expect(settings).toBeFocused();
  await expect(fox).toBeHidden();
  await expect(page.getByRole("article")).toHaveCount(8);
  let previousResult = "";
  for (const card of await page.getByRole("article").all()) {
    const link = card.getByRole("link");
    const demo = card.getByRole("button", { name: /Пример/ });
    await expect(demo).toHaveAccessibleName(new RegExp((await link.getAttribute("aria-label"))!));
    await demo.press("Enter");
    const heading = page.getByRole("heading", { level: 2 });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport({ ratio: 1 });
    if (previousResult) await expect(page.getByRole("status")).not.toContainText(previousResult);
    const region = page.getByRole("region", { name: "Пример работы" });
    await expect(region.getByRole("img")).toHaveCount(0);
    await region.locator(".action").press("Enter");
    previousResult = (await heading.textContent())!;
    await expect(page.getByRole("status")).toContainText(previousResult);
    const open = region.getByRole("link");
    await expect(open).toHaveAttribute("href", (await link.getAttribute("href"))!);
    await expect(open).toBeInViewport({ ratio: 1 });
    await region.getByRole("button", { name: "К карточке" }).press("Enter");
    await expect(demo).toBeFocused();
    await expect(demo).toBeInViewport({ ratio: 1 });
  }
});
