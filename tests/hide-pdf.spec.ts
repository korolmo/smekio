import { test, expect, type Page } from "./browser";
import { download, picture } from "./files";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";

async function marked(page: Page) {
  await page.goto("/#/hide");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Скрыть данные");
  await page.locator("#file").setInputFiles(await picture(page, 400, 200, "red", "private-name.png"));
  const canvas = page.locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 4, box.y + box.height / 4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .75, box.y + box.height * .75);
  await page.mouse.up();
  await page.getByRole("button", { name: "Создать копию" }).click();
  await expect(page.getByRole("link", { name: "Скачать копию" })).toBeVisible();
}

test("готовая закрашенная копия передаётся в PDF без исходника", async ({ page }) => {
  await marked(page);
  await page.getByRole("button", { name: "Добавить в PDF" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Фото в PDF");
  await expect(page.locator('#pages [data-state="ready"]')).toHaveCount(1);
  await expect(page.locator("#pages")).toContainText("smekio.png");
  await page.locator("#build").click();
  const bytes = await download(page, page.locator("#save"));
  const doc = await PDFDocument.load(bytes);
  expect(doc.getPageCount()).toBe(1);
  const images = doc.context.enumerateIndirectObjects().map(([, object]) => object).filter(
    (object): object is PDFRawStream => object instanceof PDFRawStream && object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"),
  );
  expect(images).toHaveLength(1);
  expect(doc.context.enumerateIndirectObjects().filter(([, object]) => object instanceof PDFRawStream)).toHaveLength(2);
  const samples = await page.evaluate(async data => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(data)], { type: "image/jpeg" }));
    const canvas = document.createElement("canvas");
    canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0); image.close();
    return [[200, 100], [30, 30]].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]);
  }, [...images[0].getContents()]);
  expect(samples[0].slice(0, 3).every(n => n < 8)).toBe(true);
  expect(samples[1][0]).toBeGreaterThan(245);
  expect(samples[1].slice(1, 3).every(n => n < 8)).toBe(true);
  expect(bytes.includes(Buffer.from("private-name"))).toBe(false);
});

for (const tool of ["hide", "photo-pdf"] as const) {
  test(`${tool}: системная отправка использует байты скачивания`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "canShare", { value: () => true });
      Object.defineProperty(navigator, "share", { value: async ({ files }: ShareData) => {
        const file = files![0];
        Reflect.set(window, "shared", { name: file.name, type: file.type, bytes: [...new Uint8Array(await file.arrayBuffer())] });
      }});
    });
    if (tool === "hide") await marked(page);
    else {
      await page.goto("/#/photo-pdf");
      await page.locator("#file").setInputFiles(await picture(page));
      await page.locator("#build").click();
    }
    const save = page.locator("#save");
    const bytes = await download(page, save);
    expect(await page.evaluate(() => Reflect.get(window, "shared"))).toBeUndefined();
    const share = page.getByRole("button", { name: "Поделиться", exact: true });
    for (const scheme of ["light", "dark"]) {
      await page.evaluate(scheme => { document.documentElement.style.colorScheme = scheme; }, scheme);
      await expect(share).toBeVisible();
      const bounds = (await share.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      const primary = (await save.boundingBox())!;
      const preceding = tool === "hide" ? (await page.getByRole("button", { name: "Добавить в PDF" }).boundingBox())! : primary;
      if (tool === "hide") expect(preceding.y - (primary.y + primary.height)).toBeGreaterThanOrEqual(8);
      expect(bounds.y - (preceding.y + preceding.height)).toBeGreaterThanOrEqual(8);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await share.press("Enter");
    await expect.poll(() => page.evaluate(() => Reflect.get(window, "shared"))).toEqual({
      name: tool === "hide" ? "smekio.png" : "smekio.pdf",
      type: tool === "hide" ? "image/png" : "application/pdf", bytes: [...bytes],
    });
    await expect(save).toBeVisible();
  });
}

test("добавление сохраняет порядок, отмена и история не дублируют страницу", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/photo-pdf");
  await page.locator("#file").setInputFiles(await picture(page, 120, 80, "blue", "first.png"));
  await page.locator("#build").click();
  const previous = await download(page, page.locator("#save"));
  await marked(page);
  const original = await download(page, page.locator("#save"));
  const send = page.getByRole("button", { name: "Добавить в PDF" });
  await send.press("Enter");
  await page.getByRole("button", { name: "Отмена", exact: true }).last().click();
  await expect(send).toBeEnabled();
  expect(await download(page, page.locator("#save"))).toEqual(original);
  await page.goBack();
  expect(await download(page, page.locator("#save"))).toEqual(previous);
  await page.goForward();
  await expect(send).toBeVisible();
  await send.evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
  await expect(page.getByRole("heading", { name: "В PDF уже есть страницы" })).toHaveCount(1);
  await page.getByRole("button", { name: "Добавить в конец" }).click();
  await expect(page.locator('#pages [data-state="ready"]')).toHaveCount(2);
  await expect(page.locator("#pages li b")).toHaveText(["1. first.png", "2. smekio.png"]);
  await page.locator("#build").click();
  const result = await download(page, page.locator("#save"));
  expect((await PDFDocument.load(result)).getPageCount()).toBe(2);
  await page.goBack();
  await expect(send).toBeVisible();
  await page.goForward();
  expect(await download(page, page.locator("#save"))).toEqual(result);
  await expect(page.locator("#pages li")).toHaveCount(2);
  await page.goBack();
  await expect(send).toBeVisible();
  await send.click();
  await expect(page.getByRole("button", { name: "Добавить в конец" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Фото в PDF");
  await expect(page.locator("#pages li")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Добавить в конец" })).toBeHidden();
});

test("изменение разметки и замена исключают прежнюю передачу", async ({ page }) => {
  await marked(page);
  const send = page.getByRole("button", { name: "Добавить в PDF" });
  const surface = page.getByRole("application");
  await surface.press("Home"); await surface.press("Enter");
  await expect(send).toBeHidden();
  await surface.press("Escape");
  await expect(send).toBeVisible();
  await surface.press("Enter"); await surface.press("Shift+ArrowRight");
  await surface.press("Shift+ArrowDown"); await surface.press("Enter");
  await expect(send).toBeHidden();
  await page.locator("#apply").click();
  await expect(send).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#file").setInputFiles(await picture(page, 300, 200, "green", "other.png"));
  await expect(page.locator("#name")).toHaveText("other.png");
  await expect(send).toBeHidden();
  await expect(page.locator("#save[href]")).toHaveCount(0);
});

for (const tool of ["hide", "photo-pdf"] as const) {
  test(`${tool}: отмена, ошибка и отсутствие поддержки сохраняют скачивание`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(() => {
      Reflect.set(window, "shareMode", "cancel");
      Object.defineProperty(navigator, "canShare", { value: () => Reflect.get(window, "shareMode") !== "unsupported" });
      Object.defineProperty(navigator, "share", { value: async () => {
        if (Reflect.get(window, "shareMode") === "cancel") throw new DOMException("cancel", "AbortError");
        throw new DOMException("failure", "NotAllowedError");
      }});
    });
    if (tool === "hide") await marked(page);
    else {
      await page.goto("/#/photo-pdf");
      await page.locator("#file").setInputFiles(await picture(page));
      await page.locator("#build").click();
    }
    const save = page.locator("#save"), share = page.getByRole("button", { name: "Поделиться", exact: true });
    const bytes = await download(page, save);
    await share.press("Enter");
    await expect(page.getByText("Отправка отменена.")).toBeVisible();
    await expect(save).toBeVisible();
    await page.evaluate(() => Reflect.set(window, "shareMode", "error"));
    await share.click();
    await expect(page.getByText("Не удалось поделиться. Скачайте файл.")).toBeVisible();
    await page.evaluate(() => Reflect.set(window, "shareMode", "unsupported"));
    await share.click();
    await expect(page.getByText("Отправка недоступна. Скачайте файл.")).toBeVisible();
    await expect(share).toBeHidden();
    expect(await download(page, save)).toEqual(bytes);
    for (const scheme of ["light", "dark"]) {
      await page.evaluate(scheme => { document.documentElement.style.colorScheme = scheme; }, scheme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}

test("без системного API доступны скачивание PNG и PDF", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: undefined });
    Object.defineProperty(navigator, "share", { value: undefined });
  });
  await marked(page);
  await expect(page.getByRole("button", { name: "Поделиться", exact: true })).toBeHidden();
  expect((await download(page, page.locator("#save"))).subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  await page.getByRole("button", { name: "Добавить в PDF" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Фото в PDF");
  await page.locator("#build").click();
  await expect(page.getByRole("button", { name: "Поделиться", exact: true })).toBeHidden();
  expect((await PDFDocument.load(await download(page, page.locator("#save")))).getPageCount()).toBe(1);
});

test("удаление результата во время подтверждения прерывает старую передачу", async ({ page }) => {
  await page.goto("/#/photo-pdf");
  await page.locator("#file").setInputFiles(await picture(page));
  await page.locator("#build").click();
  const pdf = await download(page, page.locator("#save"));
  await marked(page);
  await page.getByRole("button", { name: "Добавить в PDF" }).click();
  await expect(page.getByRole("button", { name: "Добавить в конец" })).toBeVisible();
  // Model a source invalidation while the receiver is waiting for consent.
  await page.locator("#remove").evaluate(button => (button as HTMLButtonElement).click());
  await expect(page.getByRole("button", { name: "Добавить в конец" })).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Скрыть данные");
  await expect(page.locator("#choose")).toBeEnabled();
  await expect(page.locator("#save[href]")).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Фото в PDF");
  await expect(page.locator("#pages li")).toHaveCount(1);
  expect(await download(page, page.locator("#save"))).toEqual(pdf);
});
