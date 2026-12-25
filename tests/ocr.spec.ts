import { test, expect, type Page } from "./browser";
import { degrees, PDFDocument } from "pdf-lib";
import { download } from "./files";

async function textImage(page: Page, lines: string[], type = "image/png") {
  const data = await page.evaluate(({ lines, type }) => {
    const canvas = document.createElement("canvas"); canvas.width = 1200; canvas.height = 600;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "black"; ctx.font = "64px Arial";
    lines.forEach((line, i) => ctx.fillText(line, 50, 100 + i * 95));
    return canvas.toDataURL(type).split(",")[1];
  }, { lines, type });
  return { name: `scan.${type.split("/")[1]}`, mimeType: type, buffer: Buffer.from(data, "base64") };
}

test("PDF text extraction preserves text and line breaks without OCR", async ({ page }) => {
  const pdf = await PDFDocument.create();
  const sheet = pdf.addPage();
  sheet.drawText("First line", { x: 30, y: 700 });
  sheet.drawText("Second line", { x: 30, y: 670 });
  await page.goto("/#/ocr");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Распознать текст");
  await page.locator("#file").setInputFiles({ name: "text.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()) });
  await page.getByRole("button", { name: "Распознать" }).click();
  await expect(page.locator("#ocr-output")).toHaveValue("First line\nSecond line");
  await expect(page.locator("#result-title")).toBeFocused();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 780 });
    await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
    await page.locator("#result-title").evaluate(el => el.scrollIntoView({ block: "start" }));
    await expect(page.locator("#result-title")).toBeInViewport();
    await expect(page.locator("#ocr-output")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.locator("#result-title").press("Tab");
  await expect(page.locator("#ocr-output")).toBeFocused();
});

test("Russian and English photo OCR, editable TXT, cancellation and no persistent data", async ({ page, context }, info) => {
  test.setTimeout(150000);
  const requests: string[] = [], outside: string[] = [];
  const origin = new URL(info.project.use.baseURL!).origin;
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.protocol === "data:" || url.protocol === "blob:") return route.continue();
    if (url.origin !== origin || route.request().method() !== "GET") { outside.push(url.href); return route.abort(); }
    requests.push(url.pathname); return route.continue();
  });
  await page.goto("/#/ocr");
  await page.locator("#file").setInputFiles(await textImage(page, ["Проверка текста", "Номер 48275"]));
  await page.locator("#start").click();
  await expect(page.locator("#ocr-output")).toHaveValue(/Проверка текста\s+Номер 48275/, { timeout: 90000 });
  expect(requests.some(r => r.includes("rus.traineddata"))).toBe(true);
  expect(requests.some(r => r.includes("eng.traineddata"))).toBe(false);
  await page.locator("#ocr-output").fill("Исправленный текст\n48275");
  expect((await download(page, page.locator("#save"))).toString("utf8")).toBe("Исправленный текст\n48275");
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, "writeText", { configurable: true, value: () => Promise.reject(Error("denied")) });
  });
  await page.locator("#copy").click();
  await expect(page.locator("#ocr-output")).toBeFocused();
  await expect(page.locator("#status")).toContainText("Текст выделен");
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await page.goBack();
  await expect(page.locator("#ocr-output")).toHaveValue("Исправленный текст\n48275");
  page.once("dialog", dialog => dialog.dismiss());
  await page.locator("#clear").click();
  await expect(page.locator("#ocr-output")).toHaveValue("Исправленный текст\n48275");
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#file").setInputFiles(await textImage(page, ["English text", "Order 48275"], "image/jpeg"));
  await page.locator("#language").selectOption("eng");
  await page.locator("#start").click();
  await page.locator("#cancel").click();
  await expect(page.locator("#status")).toContainText("отменена");
  await page.locator("#start").click();
  await expect(page.locator("#ocr-output")).toHaveValue(/English text\s+Order 48275/, { timeout: 90000 });
  expect(requests.some(r => r.includes("eng.traineddata"))).toBe(true);
  expect(requests.some(r => r.includes("pdf.worker") || r.includes("thumbnails-"))).toBe(false);
  expect(outside).toEqual([]);
  expect((await context.storageState({ indexedDB: true })).origins.flatMap(origin => (origin as { indexedDB?: unknown[] }).indexedDB ?? [])).toEqual([]);
  await page.locator("#clear").click();
  await expect(page.locator("#result")).toBeHidden();
});

test("mixed language recognizes both alphabets from WebP", async ({ page }) => {
  test.setTimeout(150000);
  await page.goto("/#/ocr");
  const file = await textImage(page, ["Проверка текста", "English text"], "image/webp");
  // Browsers without a WebP encoder return PNG from Canvas; the input still accepts both containers.
  if (file.buffer.toString("ascii", 8, 12) !== "WEBP") {
    file.name = "scan.png"; file.mimeType = "image/png";
  }
  await page.locator("#file").setInputFiles(file);
  await page.locator("#language").selectOption("rus+eng");
  await page.locator("#start").click();
  await expect(page.locator("#ocr-output")).toHaveValue(/Проверка текста\s+English text/, { timeout: 90000 });
});

test("mixed PDF uses text or image by page and can force OCR", async ({ page }) => {
  test.setTimeout(150000);
  await page.goto("/#/ocr");
  const pdf = await PDFDocument.create();
  const scan = await pdf.embedPng((await textImage(page, ["Проверка текста", "Номер 48275"])).buffer);
  pdf.addPage([600, 300]).drawImage(scan, { x: 0, y: 0, width: 600, height: 300 });
  pdf.addPage([600, 300]).drawText("Digital text", { x: 25, y: 220, size: 32 });
  await page.locator("#file").setInputFiles({ name: "mixed.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()) });
  await page.locator("#pages").fill("2,1");
  await page.locator("#start").click();
  await expect(page.locator("#ocr-output")).toHaveValue(/Digital text\s+Проверка текста\s+Номер 48275/, { timeout: 90000 });
  await page.locator("#pages").fill("2");
  await page.locator("#language").selectOption("eng");
  await page.locator("#force").check();
  await page.locator("#start").click();
  await expect(page.locator("#ocr-output")).toHaveValue("Digital text", { timeout: 90000 });
  await expect(page.locator("#pdf-note")).toContainText("исходный слой");
  const bytes = await download(page, page.locator("#save-pdf"));
  await page.locator("#file").setInputFiles({ name: "result.pdf", mimeType: "application/pdf", buffer: bytes });
  await expect(page.locator("#pages")).toHaveValue("1");
  await expect(page.locator("#force")).not.toBeChecked();
  await page.locator("#start").click();
  await expect(page.locator("#ocr-output")).toHaveValue("Digital text");
});

test("scanner explicitly hands over the resulting scan and retains work on return", async ({ page }) => {
  await page.goto("/#/scanner");
  await page.locator("#file").setInputFiles(await textImage(page, ["English text"]));
  await page.locator("#full").click();
  await page.locator("#rectify").click();
  await page.locator("#send-ocr").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Распознать текст");
  await expect(page.locator("#filename")).toHaveText("Скан.png");
  await page.getByRole("link", { name: "Вернуться к сканеру" }).click();
  await expect(page.locator("#send-ocr")).toBeVisible();
});

test("failed model load can retry, empty image has explicit result", async ({ page }) => {
  test.setTimeout(150000);
  await page.goto("/#/ocr");
  await page.locator("#file").setInputFiles(await textImage(page, []));
  await page.route(/rus\.traineddata[^/]*\.gz/, route => route.abort());
  await page.locator("#start").click();
  await expect(page.locator("#error")).toContainText("Не удалось загрузить языковые данные", { timeout: 90000 });
  await page.unroute(/rus\.traineddata[^/]*\.gz/);
  await page.locator("#start").click();
  await expect(page.locator("#status")).toContainText("Текст не найден", { timeout: 90000 });
  await expect(page.locator("#ocr-output")).toHaveValue("");
  await expect(page.locator("#save")).toBeDisabled();
  await expect(page.locator("#save-pdf")).toBeDisabled();
});

test("searchable PDF keeps the page selection, rotation and original text exactly once", async ({ page }) => {
  test.setTimeout(150000);
  await page.goto("/#/ocr");
  const doc = await PDFDocument.create();
  const scan = await doc.embedPng((await textImage(page, ["Проверка текста", "Номер 48275"])).buffer);
  const turned = doc.addPage([350, 640]);
  turned.setCropBox(20, 15, 300, 600);
  turned.setRotation(degrees(90));
  turned.drawImage(scan, { x: 320, y: 15, width: 600, height: 300, rotate: degrees(90) });
  doc.addPage([600, 300]).drawText("Digital text", { x: 25, y: 220, size: 32 });
  doc.addPage([520, 400]);
  doc.addPage().drawText("Excluded");
  const load = (buffer: Buffer) => page.locator("#file").setInputFiles({ name: "mixed.pdf", mimeType: "application/pdf", buffer });
  await load(Buffer.from(await doc.save()));
  await page.locator("#pages").fill("2,1,3");
  await page.locator("#start").click();
  const content = page.locator("#ocr-output");
  await expect(content).toHaveValue(/Digital text\s+Проверка текста\s+Номер 48275/, { timeout: 90000 });
  const button = page.getByRole("button", { name: "Скачать PDF с поиском" });
  await expect(button).toBeEnabled();
  await page.locator("#pages").fill("2");
  await expect(button).toBeDisabled();
  await page.locator("#pages").fill("2,1,3");
  await page.locator("#language").selectOption("eng");
  await expect(button).toBeDisabled();
  await page.locator("#language").selectOption("rus");
  await page.locator("#force").check();
  await expect(button).toBeDisabled();
  await page.locator("#force").uncheck();
  await content.fill("Мои правки");
  await expect(page.locator("#pdf-note")).toContainText("TXT");
  await button.evaluate((element) => {
    (element as HTMLButtonElement).click();
    document.getElementById("cancel")!.click();
  });
  await expect(page.locator("#status")).toContainText("отменена");
  await expect(button).toBeEnabled();
  const bytes = await download(page, button);
  const copy = await PDFDocument.load(bytes);
  expect(copy.getPages().map(p => p.getRotation().angle)).toEqual([0, 90, 0]);
  expect(copy.getPage(1).getCropBox()).toEqual(turned.getCropBox());
  expect(copy.getPage(2).getSize()).toEqual({ width: 520, height: 400 });
  expect(await content.inputValue()).toBe("Мои правки");
  page.once("dialog", dialog => dialog.accept());
  await load(bytes);
  await expect(page.locator("#pages")).toHaveValue("1-3");
  await page.locator("#pages").fill("1,2");
  await page.route(/traineddata/, route => route.abort());
  await page.locator("#start").click();
  await expect(content).toHaveValue(/^Digital text\s+Проверка текста\s+Номер 48275\s*$/, { timeout: 30000 });
});

test("searchable PDF from a photo is found in the workshop and read without models", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/#/tools");
  await page.getByRole("searchbox").fill("PDF с поиском");
  await page.locator('article a[href="#/ocr"]').click({ timeout: 5000 });
  await page.locator("#file").setInputFiles(await textImage(page, ["English text", "Order 48275"]));
  await page.locator("#language").selectOption("eng");
  await page.locator("#start").click();
  await expect(page.locator("#ocr-output")).toHaveValue(/English text\s+Order 48275/, { timeout: 90000 });
  const button = page.getByRole("button", { name: "Скачать PDF с поиском" });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 780 });
    await expect(button).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const bytes = await download(page, button);
  const pdf = await PDFDocument.load(bytes);
  const { width, height } = pdf.getPage(0).getSize();
  expect(width / height).toBeCloseTo(2, 1);
  await page.locator("#file").setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: bytes });
  await expect(page.locator("#pages")).toHaveValue("1");
  await page.route(/traineddata/, route => route.abort());
  await page.locator("#start").click();
  await expect(page.locator("#ocr-output")).toHaveValue(/^English text\s+Order 48275\s*$/);
});
