import { test, expect, type Page } from "./browser";
import { download, picture } from "./files";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { createHash } from "node:crypto";

async function documentPhotos(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext("2d")!;
    const pixels = ctx.createImageData(800, 600);
    let seed = 123456;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = seed >>> 25 | 128;
      pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    ctx.fillStyle = "black";
    ctx.font = "16px sans-serif";
    for (let y = 30; y < 600; y += 30) ctx.fillText("Document 12345 — sample text", 20, y);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return [1, 2].map(n => ({ name: `лист-${n}.png`, mimeType: "image/png", buffer: Buffer.from(data, "base64") }));
}

test("лимит всего PDF, точный вес, страницы и окончательная копия", async ({ page }) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: () => true });
    Object.defineProperty(navigator, "share", { value: async ({ files }: ShareData) => {
      const file = files![0];
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
      Reflect.set(window, "shared", { size: file.size, digest: [...digest] });
    }});
  });
  await page.goto("/#/photo-pdf");
  await page.locator("#file").setInputFiles(await documentPhotos(page));
  await page.getByRole("button", { name: "Повернуть, страница 2" }).click();
  await page.locator("#build").click();
  const normal = await download(page, page.locator("#save"));
  const target = Math.floor(normal.length * 0.8 / 1000);
  await page.getByLabel("Максимальный размер PDF").fill(String(target));
  await expect(page.locator("#save")).not.toHaveAttribute("href", /.+/);
  await page.locator("#build").click();
  const limited = await download(page, page.locator("#save"));
  expect(limited.length).toBeLessThanOrEqual(target * 1000);
  expect(limited.length).toBeLessThan(normal.length);
  const doc = await PDFDocument.load(limited);
  const normalDoc = await PDFDocument.load(normal);
  expect(doc.getPageCount()).toBe(2);
  expect(doc.getPages().map(p => p.getSize())).toEqual(normalDoc.getPages().map(p => p.getSize()));
  const layoutStreams = (file: PDFDocument) => file.context.enumerateIndirectObjects().map(([, object]) => object).filter(
    (object): object is PDFRawStream => object instanceof PDFRawStream && !object.dict.has(PDFName.of("Subtype")),
  ).map(stream => Buffer.from(stream.getContents()).toString("ascii"));
  expect(layoutStreams(doc)).toEqual(layoutStreams(normalDoc));
  await expect(page.locator("#size")).toHaveAttribute("data-bytes", String(limited.length));
  await expect(page.locator("#limit-result")).toContainText("Лимит соблюдён");
  await page.locator("#share").click();
  await expect(page.locator("#share-status")).toContainText("Файл передан");
  const shared = await page.evaluate(() => Reflect.get(window, "shared"));
  expect(shared.size).toBe(limited.length);
  expect(Buffer.from(shared.digest).equals(createHash("sha256").update(limited).digest())).toBe(true);
  const images = doc.context.enumerateIndirectObjects().map(([, object]) => object).filter(
    (object): object is PDFRawStream => object instanceof PDFRawStream && object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"),
  );
  await page.getByRole("button", { name: "Проверить страницы PDF" }).click();
  for (const [index, image] of images.entries()) {
    if (index) await page.locator("#next").click();
    await expect(page.locator("#caption")).toContainText("Копия в PDF");
    await page.getByRole("button", { name: "100%" }).click();
    const preview = page.locator("#view img");
    await expect(preview).toBeVisible();
    const actual = await preview.evaluate(async el => {
      const img = el as HTMLImageElement;
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const line = ctx.getImageData(20, 14, 260, 20).data;
      const darkPixels = line.filter((value, i) => i % 4 === 0 && value < 60).length;
      const bytes = await (await fetch(img.src)).arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      return { size: bytes.byteLength, digest: [...digest], width: img.naturalWidth, visibleWidth: img.getBoundingClientRect().width, darkPixels };
    });
    expect(actual.size).toBe(image.getContents().length);
    expect(Buffer.from(actual.digest).equals(createHash("sha256").update(image.getContents()).digest())).toBe(true);
    expect(actual.width).toBe(index ? 600 : 800);
    expect(actual.visibleWidth).toBeCloseTo(actual.width, 0);
    if (index === 0) expect(actual.darkPixels).toBeGreaterThan(100);
  }
  await page.locator("#close").click();
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await page.goBack();
  expect((await download(page, page.locator("#save"))).equals(limited)).toBe(true);
  await page.getByLabel("Максимальный размер PDF").fill("1");
  await expect(page.locator("#share")).toBeHidden();
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    const qualities: number[] = [];
    Reflect.set(window, "qualities", qualities);
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      if (quality !== undefined) qualities.push(quality);
      return original.call(this, callback, type, quality);
    };
  });
  await page.locator("#build").click();
  await expect(page.locator("#error")).toContainText("Не удалось уложиться", { timeout: 20000 });
  expect(await page.evaluate(() => Reflect.get(window, "qualities"))).toEqual([0.92, 0.92, 0.86, 0.86, 0.8, 0.8, 0.74, 0.74, 0.68, 0.68]);
  await expect(page.locator("#save")).not.toHaveAttribute("href", /.+/);
  await expect(page.locator("#pages li")).toHaveCount(2);
  await page.getByLabel("Максимальный размер PDF").fill("2");
  await page.getByLabel("Единица размера PDF").selectOption("1000000");
  await page.locator("#build").click();
  expect((await download(page, page.locator("#save"))).equals(normal)).toBe(true);
  await expect(page.locator("#limit-result")).toContainText("Обычное качество сохранено");
  await page.getByLabel("Максимальный размер PDF").clear();
  await page.locator("#build").click();
  expect((await download(page, page.locator("#save"))).equals(normal)).toBe(true);
  await expect(page.locator("#limit-result")).toBeHidden();
});

test("сканы добавляются в PDF, заданный лимит сохраняется при возврате", async ({ page }) => {
  await page.goto("/#/scanner");
  await page.locator("#file").setInputFiles(await picture(page, 400, 300, "white"));
  await page.locator("#rectify").click();
  await page.locator("#send-pdf").click();
  await expect(page.locator("#pages li[data-state=ready]")).toHaveCount(1);
  const input = page.getByLabel("Максимальный размер PDF");
  await input.fill("500");
  await page.locator("#build").click();
  const first = await download(page, page.locator("#save"));
  expect(first.length).toBeLessThanOrEqual(500000);
  await page.getByRole("link", { name: "Вернуться к сканеру" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Сканер");
  await page.locator("#file").setInputFiles(await picture(page, 300, 400, "white"));
  await page.locator("#rectify").click();
  await page.locator("#send-pdf").click();
  await page.getByRole("button", { name: "Добавить в конец" }).click();
  await expect(page.locator("#pages li[data-state=ready]")).toHaveCount(2);
  await expect(input).toHaveValue("500");
  await expect(page.locator("#save")).not.toHaveAttribute("href", /.+/);
  await page.locator("#build").click();
  const second = await download(page, page.locator("#save"));
  expect(second.length).toBeLessThanOrEqual(500000);
  expect((await PDFDocument.load(second)).getPageCount()).toBe(2);
});

test("лимит учитывает согласие на белый фон и исключение повреждённой страницы", async ({ page }) => {
  await page.goto("/#/photo-pdf");
  const transparent = await picture(page, 300, 200, "transparent", "прозрачная.png");
  const broken = { name: "ошибка.jpg", mimeType: "image/jpeg", buffer: Buffer.from("broken") };
  await page.locator("#file").setInputFiles([transparent, broken]);
  await expect(page.locator("#pages li[data-state=ready]")).toHaveCount(1);
  await expect(page.locator("#pages li[data-state=error]")).toHaveCount(1);
  const input = page.getByLabel("Максимальный размер PDF");
  await input.fill("0,100001");
  await page.getByLabel("Единица размера PDF").selectOption("1000000");
  await expect(page.locator("#build")).toBeDisabled();
  await page.locator("#accept").check();
  await page.locator("#build").click();
  await expect(page.locator("#omit")).toBeVisible();
  await page.locator("#omit .soft").click();
  await expect(page.locator("#save")).not.toHaveAttribute("href", /.+/);
  await page.locator("#build").click();
  await page.locator("#skip").click();
  const pdf = await download(page, page.locator("#save"));
  expect(pdf.length).toBeLessThanOrEqual(100001);
  expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
  await expect(page.locator("#limit-result")).toContainText(/100\s001/);
  await expect(page.locator("#pages li")).toHaveCount(2);
  await page.locator("#accept").uncheck();
  await expect(page.locator("#save")).not.toHaveAttribute("href", /.+/);
});

test("отмена при подборе качества, ввод, повтор и отсутствие старой ссылки", async ({ page }) => {
  await page.goto("/#/photo-pdf");
  await page.locator("#file").setInputFiles(await documentPhotos(page));
  await page.locator("#build").click();
  await download(page, page.locator("#save"));
  const input = page.getByLabel("Максимальный размер PDF");
  await input.fill("-1");
  await expect(page.locator("#limit-error")).toBeVisible();
  await expect(page.locator("#build")).toBeDisabled();
  await input.fill("1");
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      return original.call(this, blob => {
        if (quality !== undefined && quality < 0.92) setTimeout(() => callback(blob), 700);
        else callback(blob);
      }, type, quality);
    };
  });
  await page.locator("#build").click();
  await expect(page.locator("#status")).toContainText("Подбираем размер PDF");
  await page.locator("#cancel").click();
  await expect(page.locator("#status")).toContainText("Обработка отменена");
  await expect(page.locator("#save")).not.toHaveAttribute("href", /.+/);
  await expect(page.locator("#pages li")).toHaveCount(2);
  await input.clear();
  await page.locator("#build").click();
  expect((await PDFDocument.load(await download(page, page.locator("#save")))).getPageCount()).toBe(2);
});

test("настройки размера доступны на узких и широком экранах в обеих темах", async ({ page }) => {
  await page.goto("/#/photo-pdf");
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      const input = page.getByLabel("Максимальный размер PDF");
      await expect(input).toBeVisible();
      await input.focus();
      await page.keyboard.type("500");
      await expect(input).toHaveValue("500");
      await page.keyboard.press("Tab");
      await expect(page.getByLabel("Единица размера PDF")).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await input.clear();
    }
  }
  await page.setViewportSize({ width: 320, height: 800 });
  await page.getByLabel("Максимальный размер PDF").fill("500");
  await page.locator("#file").setInputFiles(await picture(page));
  await page.locator("#build").click();
  await expect(page.locator("#review")).toBeVisible();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator("#save")).toBeVisible();
      await page.locator("#review").focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#preview")).toBeVisible();
      await page.locator("#zoom").click();
      await expect(page.locator("#view img")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.keyboard.press("Escape");
      await expect(page.locator("#preview")).toBeHidden();
    }
  }
});
