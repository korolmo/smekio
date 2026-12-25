import { test, expect, type Page } from "./browser";
import { documentFile, download } from "./files";
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, rgb } from "pdf-lib";

async function openVisual(page: Page, widths = [200, 300, 400]) {
  await page.goto("/#/pdf-split");
  await page.locator("#file").setInputFiles(await documentFile("pages.pdf", widths));
  await page.getByRole("button", { name: "Визуальный выбор" }).click();
  return page.getByRole("list", { name: "Страницы PDF" });
}
function contents(doc: PDFDocument) {
  return doc.getPages().map(page => {
    const stream = page.node.Contents()!;
    const streams = stream instanceof PDFArray ? stream.asArray().map(ref => doc.context.lookup(ref)) : [stream];
    return streams.map(stream => new TextDecoder().decode(decodePDFRawStream(stream as PDFRawStream).decode())).join("\n");
  });
}

test("визуальный выбор, поворот, перестановка и PDF в видимом порядке", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/#/pdf-split");
  const fixture = await documentFile("pages.pdf", [200, 300, 400]);
  const source = await PDFDocument.load(fixture.buffer);
  source.getPages().forEach(p => p.drawRectangle({ x: 10, y: 80, width: 40, height: 40, color: rgb(1, 0, 0) }));
  const buffer = Buffer.from(await source.save());
  await page.locator("#file").setInputFiles({ ...fixture, buffer });
  const original = contents(await PDFDocument.load(buffer));
  await page.getByRole("button", { name: "Визуальный выбор" }).click();
  const list = page.getByRole("list", { name: "Страницы PDF" });
  await expect(list.locator("li")).toHaveCount(3);
  await expect(list.locator("canvas").first()).toHaveAttribute("data-ready", "true");
  expect(await list.locator("canvas").first().evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    return pixels.some((r, i) => i % 4 === 0 && r > 200 && pixels[i + 1] < 55 && pixels[i + 2] < 55);
  })).toBe(true);
  await page.getByRole("checkbox", { name: "Выбрать страницу 1" }).uncheck();
  await page.getByRole("button", { name: "Выше — страница 3" }).click();
  await page.getByRole("button", { name: "Повернуть — страница 2" }).click();
  await page.locator("#build").click();
  const result = await PDFDocument.load(await download(page, page.locator("#save")));
  expect(result.getPages().map(p => [p.getWidth(), p.getRotation().angle])).toEqual([[400, 0], [300, 180]]);
  expect(contents(result)).toEqual([original[2], original[1]]);
  await page.getByRole("button", { name: "Убрать — страница 3" }).click();
  await expect(page.locator("#save[href]")).toHaveCount(0);
  await expect(list.locator("li")).toHaveCount(2);
  await page.getByRole("button", { name: "Снять выбор" }).click();
  await expect(page.locator("#build")).toBeDisabled();
  await page.getByRole("button", { name: "Выбрать все" }).click();
  await expect(page.locator("#build")).toBeEnabled();
  await page.getByRole("button", { name: "Восстановить исходный список" }).click();
  await expect(list.locator("li")).toHaveCount(3);
  await page.locator("#build").click();
  const reset = await PDFDocument.load(await download(page, page.locator("#save")));
  expect(reset.getPages().map(p => [p.getWidth(), p.getRotation().angle])).toEqual([[200, 0], [300, 90], [400, 0]]);
  expect(contents(reset)).toEqual(original);
});

test("перетаскивание и возврат к номерам с ZIP", async ({ page }) => {
  const list = await openVisual(page);
  const cards = list.locator("li");
  await cards.nth(2).dragTo(cards.first());
  await expect(cards.first()).toContainText("Страница 3");
  await page.locator("#build").click();
  const doc = await PDFDocument.load(await download(page, page.locator("#save")));
  expect(doc.getPages().map(p => p.getWidth())).toEqual([400, 200, 300]);
  await page.getByRole("button", { name: "Номера и диапазоны" }).click();
  await expect(page.locator("#save[href]")).toHaveCount(0);
  await page.locator("#ranges").fill("2-3");
  await page.locator("#mode").selectOption("pages");
  await page.locator("#build").click();
  expect((await download(page, page.locator("#save"))).readUInt32LE()).toBe(0x04034b50);
  await page.getByRole("button", { name: "Визуальный выбор" }).click();
  await expect(cards.first()).toContainText("Страница 3");
  await expect(page.locator("#save[href]")).toHaveCount(0);
});

test("доступ с клавиатуры на 320, 390 и 1440 px, светлая и тёмная темы", async ({ page }) => {
  const list = await openVisual(page, [200, 300]);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 810 });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      const check = page.getByRole("checkbox", { name: "Выбрать страницу 1" });
      await check.focus(); await page.keyboard.press("Space");
      await expect(check).not.toBeChecked();
      await page.keyboard.press("Space"); await expect(check).toBeChecked();
      const rotate = page.getByRole("button", { name: "Повернуть — страница 1" });
      await rotate.focus(); await page.keyboard.press("Enter");
      await expect(page.locator("#visual-status")).toContainText("поворот");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await list.locator("button").evaluateAll(buttons => buttons.every(b => b.getBoundingClientRect().height >= 44))).toBe(true);
    }
  }
});

test("Enter открывает визуальный список, Tab достигает действий и страниц", async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/#/pdf-split");
    await page.locator("#file").setInputFiles(await documentFile("keyboard.pdf", [200, 300, 400, 500]));
    await expect(page.locator("#build")).toBeEnabled();
    const mode = page.getByRole("button", { name: "Визуальный выбор" });
    await mode.focus();
    await page.keyboard.press("Enter");
    const title = page.getByRole("heading", { name: "Страницы документа" });
    await expect(title).toBeFocused();
    const bounds = (await title.boundingBox())!;
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.y + bounds.height).toBeLessThan(850);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Снять выбор" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Восстановить исходный список" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "К сохранению" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("list", { name: "Страницы PDF" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("checkbox", { name: "Выбрать страницу 1" })).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByRole("checkbox", { name: "Выбрать страницу 1" })).not.toBeChecked();
  }
});

test("500 страниц: миниатюры только рядом с видимой областью", async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 800 });
  await openVisual(page, Array.from({ length: 500 }, () => 200));
  const list = page.locator("#visual-pages");
  await expect(list.locator("li")).toHaveCount(500);
  await list.scrollIntoViewIfNeeded();
  await list.evaluate(element => { element.scrollTop = 0; });
  await expect(list.locator("canvas").first()).toHaveAttribute("data-ready", "true", { timeout: 20000 });
  expect(await list.locator("canvas[data-ready]").count()).toBeLessThan(30);
  await list.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect(list.locator("canvas").last()).toHaveAttribute("data-ready", "true", { timeout: 20000 });
  await expect(list.locator("canvas").first()).not.toHaveAttribute("data-ready", "true");
  expect(await list.locator("canvas[data-ready]").count()).toBeLessThan(30);
});

test("ошибка просмотра: диапазоны доступны, повтор открывает миниатюры", async ({ page }) => {
  test.setTimeout(60000);
  const worker = /\/pdf\.worker\.min-[\w-]+\.mjs$/;
  await page.context().route(worker, route => route.abort());
  const list = await openVisual(page);
  await expect(page.locator("#visual-error")).toBeVisible({ timeout: 35000 });
  await expect(list.locator("li")).toHaveCount(3);
  await page.getByRole("button", { name: "Номера и диапазоны" }).click();
  await page.locator("#ranges").fill("2");
  await page.locator("#build").click();
  expect((await PDFDocument.load(await download(page, page.locator("#save")))).getPageCount()).toBe(1);
  await page.context().unroute(worker);
  await page.getByRole("button", { name: "Визуальный выбор" }).click();
  await expect(list.locator("canvas").first()).toHaveAttribute("data-ready", "true", { timeout: 20000 });
});

test("замена, отмена создания и возврат сохраняют только текущий список", async ({ page }) => {
  const list = await openVisual(page);
  await page.getByRole("checkbox", { name: "Выбрать страницу 1" }).uncheck();
  await page.getByRole("button", { name: "Выше — страница 3" }).click();
  await page.locator("#build").click();
  const before = await download(page, page.locator("#save"));
  await page.locator("#file").setInputFiles({ name: "bad.pdf", mimeType: "application/pdf", buffer: Buffer.from("bad") });
  await expect(page.locator("#error")).toContainText("Не удалось прочитать PDF");
  expect((await download(page, page.locator("#save"))).equals(before)).toBe(true);
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await page.goBack();
  await expect(list.locator("li").nth(1)).toContainText("Страница 3");
  await expect(page.getByRole("checkbox", { name: "Выбрать страницу 1" })).not.toBeChecked();
  await page.locator("#file").setInputFiles(await documentFile("new.pdf", [500, 600]));
  await expect(list.locator("li")).toHaveCount(2);
  await expect(page.locator("#save[href]")).toHaveCount(0);
  const pattern = /\/worker-[\w-]+\.js$/;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.context().route(pattern, async route => { await gate; await route.continue().catch(() => {}); });
  try {
    await page.locator("#build").click();
    await page.locator("#cancel").click();
    await expect(page.locator("#status")).toContainText("отменена");
    await expect(page.locator("#save[href]")).toHaveCount(0);
    await expect(list.locator("li")).toHaveCount(2);
  } finally { release(); await page.context().unroute(pattern); }
  await page.locator("#build").click();
  expect((await PDFDocument.load(await download(page, page.locator("#save")))).getPages().map(p => p.getWidth())).toEqual([500, 600]);
  await page.locator("#clear").click();
  await expect(list.locator("li")).toHaveCount(0);
  await expect(page.locator("#save[href]")).toHaveCount(0);
});
