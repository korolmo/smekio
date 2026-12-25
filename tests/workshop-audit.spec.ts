import { test, expect } from "./browser";
import { download, picture } from "./files";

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
    ["уменьшить вес pdf", "pdf-compress"],
    ["сжать pdf до 2 мб", "pdf-compress"],
    ["распознать текст с фото", "ocr"],
    ["удалить фон с фото", "remove-bg"],
    ["прозрачный фон", "remove-bg"],
    ["вырезать объект", "remove-bg"],
    ["фото товаров", "products"],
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
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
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
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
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
  await expect(page.getByRole("article")).toHaveCount(13);
});

test("выдача сообщает о совпадениях, скрывает чужой пример и сохраняет фокус", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("searchbox");
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
  await page.getByRole("button", { name: "Документы" }).press("Enter");
  await search.fill("pdf");
  await expect(page.getByRole("status")).toContainText("6");
  await search.fill("склеить");
  await expect(page.getByRole("status")).toContainText("Объединить PDF");
  await search.fill("сжать pdf");
  await expect(page.getByRole("status")).toContainText("Сжать PDF");
  await search.fill("сжать pdf до 200 или 300 КБ");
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
  await page.getByRole("button", { name: "Все 13 инструментов" }).click();
  await expect(page.getByRole("article")).toHaveCount(13);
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

test("лимит 300 КБ из поиска применяется к скачанному JPG", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("searchbox").fill("сжать фото до 300 КБ");
  await expect(page.getByRole("article").getByRole("link")).toContainText("300 КБ");
  await page.getByRole("article").getByRole("link").click();
  await expect(page).toHaveURL(/\/#\/compress$/);
  await expect(page.locator("#custom")).toHaveValue("300");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("300");
  const image = await picture(page, 480, 480, "red", "photo.jpg", "image/jpeg");
  image.buffer = Buffer.concat([image.buffer, Buffer.alloc(450925 - image.buffer.length)]);
  await page.locator("#file").setInputFiles(image);
  await page.locator("#apply").click();
  await expect(page.locator("#status")).toHaveText("Копия готова", { timeout: 20000 });
  const bytes = await download(page, page.locator("#save"));
  expect(bytes.length).toBeLessThanOrEqual(300000);
  expect(bytes.readUInt16BE()).toBe(0xffd8);
});

test("пример передаёт лимит, а возврат и новый запрос сохраняют открытую работу", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("searchbox");
  await search.fill("уменьшить вес фотографии до 0,3 МБ");
  await page.getByRole("button", { name: "Пример — Сжать фото" }).click();
  await page.locator("#own").click();
  await expect(page.locator("#custom")).toHaveValue("300");
  await page.locator("#file").setInputFiles(await picture(page));
  await page.locator("#apply").click();
  const bytes = await download(page, page.locator("#save"));
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await expect(search).toHaveValue("уменьшить вес фотографии до 0,3 МБ");
  await search.fill("сжать фото до 200 КБ");
  await page.getByRole("article").getByRole("link").click();
  await expect(page.locator("#custom")).toHaveValue("300");
  await expect(page.locator("#notice")).toContainText("Запрос: до 200 КБ");
  expect(await download(page, page.locator("#save"))).toEqual(bytes);
  await page.goBack();
  await page.goForward();
  await expect(page.locator("#custom")).toHaveValue("300");
});

test("обычный вход сохраняет стандартный лимит, сложные требования получают объяснение", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("searchbox");
  for (const [query, explanation] of [
    ["JPG 800×600 до 300 КБ или 500 КБ", "Уточните одну задачу"],
    ["сжать фото до 200 или 300 КБ", "Уточните одну задачу"],
    ["сжать фото до 0,1 КБ", "Уточните одну задачу"],
    ["сжать pdf до 2 или 3 мб", "Укажите одну задачу сжатия PDF"],
    ["HEIC в JPG", "JPG, PNG и WebP"],
    ["обрезать фото", "центральной обрезки"],
    ["фото 3 на 4", "Уточните единицы размера"],
  ]) {
    await search.fill(query);
    await expect(page.getByRole("article")).toHaveCount(0);
    await expect(page.getByRole("status")).toContainText("Ничего не найдено");
    await expect(page.getByRole("status")).toContainText(explanation);
  }
  await search.fill("закрыть паспортные данные");
  await expect(page.getByRole("article").getByRole("link")).toHaveAttribute("href", "#/hide");
  await search.fill("");
  await page.getByRole("link", { name: "Сжать фото", exact: true }).click();
  await expect(page.locator('[data-limit="500"]')).toHaveAttribute("aria-pressed", "true");
});
