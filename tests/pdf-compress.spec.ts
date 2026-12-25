import { test, expect, type Page } from "./browser";
import { documentFile, download, picture } from "./files";
import { degrees, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, StandardFonts, decodePDFRawStream, rgb } from "pdf-lib";
import { readFileSync, readdirSync } from "node:fs";

async function photoJpeg(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 1000; canvas.height = 800;
    const ctx = canvas.getContext("2d")!;
    const image = ctx.createImageData(canvas.width, canvas.height);
    let seed = 123456;
    for (let i = 0; i < image.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      image.data[i] = seed >>> 24; image.data[i + 1] = seed >>> 16; image.data[i + 2] = seed >>> 8; image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    ctx.fillStyle = "white"; ctx.fillRect(20, 20, 300, 70);
    ctx.fillStyle = "black"; ctx.font = "24px sans-serif"; ctx.fillText("Photo sample", 30, 65);
    ["#e00000", "#00d000", "#0030e0"].forEach((color, i) => { ctx.fillStyle = color; ctx.fillRect(400 + i * 100, 20, 75, 75); });
    return canvas.toDataURL("image/jpeg", 0.98).split(",")[1];
  });
  return Buffer.from(data, "base64");
}
async function photographedDocument(page: Page) {
  const doc = await PDFDocument.create();
  const jpg = await doc.embedJpg(new Uint8Array(await photoJpeg(page)));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const [index, width] of [300, 400].entries()) {
    const p = doc.addPage([width, 500]);
    p.setRotation(degrees(index ? 90 : 0));
    p.drawImage(jpg, { x: 10, y: 120, width: 250, height: 200 });
    p.drawText(`Text page ${index + 1}`, { x: 20, y: 30, font });
    p.drawRectangle({ x: 20, y: 55, width: 80, height: 35, color: rgb(1, 0, 0) });
    const link = doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [20, 20, 120, 45],
      A: { S: "URI", URI: PDFString.of("https://example.test/document") } });
    p.node.set(PDFName.of("Annots"), doc.context.obj([doc.context.register(link)]));
  }
  return { name: "synthetic.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}
function pageContent(doc: PDFDocument) {
  return doc.getPages().map(p => {
    const content = p.node.Contents()!;
    const streams = content instanceof PDFArray ? content.asArray().map(ref => doc.context.lookup(ref)) : [content];
    return streams.map(stream => Buffer.from(decodePDFRawStream(stream as PDFRawStream).decode()).toString("latin1")).join("\n");
  });
}
function url(doc: PDFDocument, number: number) {
  const page = doc.getPages()[number];
  const annots = page.node.lookup(PDFName.of("Annots"), PDFArray);
  const link = annots.lookup(0, PDFDict);
  return link.lookup(PDFName.of("A"), PDFDict).lookup(PDFName.of("URI"), PDFString).decodeText();
}
function images(doc: PDFDocument) {
  return doc.context.enumerateIndirectObjects().flatMap(([ref, object]) => object instanceof PDFRawStream &&
    object.dict.lookup(PDFName.of("Subtype")) === PDFName.of("Image") ? [{ ref, image: object }] : []);
}
async function samples(page: Page, jpeg: Uint8Array) {
  return page.evaluate(async data => {
    const image = new Image(); image.src = "data:image/jpeg;base64," + data; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext("2d")!; ctx.drawImage(image, 0, 0);
    return [437, 537, 637].map(x => [...ctx.getImageData(x, 57, 1, 1).data].slice(0, 3));
  }, Buffer.from(jpeg).toString("base64"));
}

test("сжать готовый PDF, сохранить страницы, текст, поворот и URL", async ({ page }) => {
  await page.goto("/#/pdf-compress");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Сжать PDF");
  const input = await photographedDocument(page);
  const original = await PDFDocument.load(input.buffer);
  await page.locator("#file").setInputFiles(input);
  await expect(page.locator("#source-info")).toContainText("Фото для сжатия: 1");
  await page.locator("#build").click();
  const output = await download(page, page.locator("#save"));
  expect(output.length).toBeLessThan(input.buffer.length);
  const result = await PDFDocument.load(output);
  expect(result.getPages().map(p => [p.getWidth(), p.getHeight(), p.getRotation().angle])).toEqual([[300, 500, 0], [400, 500, 90]]);
  expect(pageContent(result)).toEqual(pageContent(original));
  expect(url(result, 0)).toBe(url(original, 0));
  expect(url(result, 1)).toBe(url(original, 1));
  expect(images(result)).toHaveLength(1);
  expect(images(result)[0].ref.toString()).toBe(images(original)[0].ref.toString());
  expect(images(result)[0].image.getContents().length).toBeLessThan(images(original)[0].image.getContents().length);
  const before = await samples(page, images(original)[0].image.getContents());
  const after = await samples(page, images(result)[0].image.getContents());
  for (const [index, color] of after.entries()) {
    expect(color[index]).toBeGreaterThan(170);
    color.forEach((value, channel) => expect(Math.abs(value - before[index][channel])).toBeLessThan(12));
  }
});

test("обычный PDF из Фото в PDF сжимается без удаления профиля из тестового JPEG", async ({ page }) => {
  await page.goto("/#/photo-pdf");
  const jpeg = await photoJpeg(page);
  await page.locator("#file").setInputFiles({ name: "canvas.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await page.locator("#build").click();
  const packed = await download(page, page.locator("#save"));
  const original = await PDFDocument.load(packed);
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await page.getByRole("region", { name: "Документы", exact: true }).getByRole("button", { name: "Ещё действия · 4" }).click();
  await page.getByRole("link", { name: "Сжать PDF", exact: true }).click();
  await expect(page.locator("#pdf-limit")).toHaveValue("");
  await page.locator("#file").setInputFiles({ name: "from-photo.pdf", mimeType: "application/pdf", buffer: packed });
  await expect(page.locator("#source-info")).toContainText("Фото для сжатия: 1");
  await page.locator("#build").click();
  const compressed = await download(page, page.locator("#save"));
  expect(compressed.length).toBeLessThan(packed.length);
  const result = await PDFDocument.load(compressed);
  expect(pageContent(result)).toEqual(pageContent(original));
  const before = await samples(page, images(original)[0].image.getContents()), after = await samples(page, images(result)[0].image.getContents());
  after.forEach((color, index) => color.forEach((value, channel) => expect(Math.abs(value - before[index][channel])).toBeLessThan(12)));
});

test("компактное сравнение страниц с вписыванием на ПК и телефоне", async ({ page }, info) => {
  test.setTimeout(90000);
  await page.goto("/#/pdf-compress");
  await page.locator("#file").setInputFiles(await photographedDocument(page));
  await page.locator("#build").click();
  await expect(page.locator("#compare")).toBeVisible({ timeout: 20000 });
  for (const width of [1440, 320, 390]) {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light" });
    await page.getByRole("button", { name: "Сравнить до и после" }).press("Enter");
    await expect(page.locator("#comparison canvas")).toHaveCount(2, { timeout: 25000 });
    const layout = await page.locator("#comparison").evaluate(dialog => {
      const rect = (selector: string) => dialog.querySelector(selector)!.getBoundingClientRect();
      const title = rect("#compare-title"), close = rect("#compare-close");
      const controls = rect(".compare-controls");
      const buttons = [...dialog.querySelectorAll("button")].map(b => b.getBoundingClientRect());
      const panes = [...dialog.querySelectorAll(".compare-pane")].map(pane => {
        const view = pane.getBoundingClientRect(), canvas = pane.querySelector("canvas")!.getBoundingClientRect();
        return { visible: view.bottom <= innerHeight && view.top >= 0, fits: canvas.width <= view.width && canvas.height <= view.height };
      });
      return { headerOneRow: title.top < close.bottom && close.top < title.bottom, controlHeight: controls.height,
        buttonsAccessible: buttons.every(b => b.height >= 44 && b.width >= 44), panes };
    });
    expect(layout.headerOneRow).toBe(true);
    expect(layout.controlHeight).toBeLessThanOrEqual(width === 1440 ? 52 : 100);
    expect(layout.buttonsAccessible).toBe(true);
    expect(layout.panes.every(p => p.visible && p.fits)).toBe(true);
    await page.screenshot({ path: info.outputPath(`compare-${width}.png`) });
    const changed = await page.locator("#comparison").evaluate(dialog => {
      const canvases = [...dialog.querySelectorAll("canvas")];
      const [a, b] = canvases.map(canvas => canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data);
      let difference = 0;
      for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) difference++;
      return difference;
    });
    expect(changed).toBeGreaterThan(100);
    await page.getByRole("button", { name: "Увеличить детали" }).click();
    await expect(page.locator("#comparison[data-detail=true] canvas")).toHaveCount(2, { timeout: 25000 });
    expect(await page.locator("#before canvas").evaluate((canvas: HTMLCanvasElement) => Math.max(canvas.width, canvas.height))).toBe(2000);
    if (width === 1440) {
      await page.getByRole("button", { name: "Следующая страница" }).press("Enter");
      await expect(page.locator("#compare-status")).toContainText("Страница 2 из 2", { timeout: 25000 });
      expect(await page.locator("#before canvas").evaluate((canvas: HTMLCanvasElement) => canvas.width > canvas.height)).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(page.locator("#comparison")).toBeHidden();
  }
});

test("достижимый и невозможный лимит, исходный файл без лишнего перекодирования", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/#/pdf-compress");
  const source = await photographedDocument(page);
  await page.locator("#file").setInputFiles(source);
  await page.locator("#build").click();
  const normal = await download(page, page.locator("#save"));
  const limit = page.getByLabel("Максимальный размер PDF (необязательно)");
  const kb = Math.floor(normal.length * 0.95 / 1000);
  await limit.fill(String(kb / 1000));
  await page.getByLabel("Единица размера PDF").selectOption("1000000");
  await expect(page.locator("#save[href]")).toHaveCount(0);
  await page.locator("#build").click();
  const fitted = await download(page, page.locator("#save"));
  expect(fitted.length).toBeLessThanOrEqual(kb * 1000);
  await expect(page.locator("#limit-result")).toContainText("Лимит соблюдён");
  await expect(page.locator("#difference")).toContainText("%");
  await limit.fill("1");
  await page.getByLabel("Единица размера PDF").selectOption("1000");
  await page.locator("#build").click();
  await expect(page.locator("#limit-result")).toContainText("не достигнут", { timeout: 35000 });
  const best = await download(page, page.locator("#save"));
  expect(best.length).toBeLessThan(source.buffer.length);
  expect(best.length).toBeGreaterThan(1000);
  await expect(page.locator("#save")).toContainText("Скачать уменьшенный PDF");
  await limit.fill(String(Math.ceil(source.buffer.length / 1000)));
  await page.locator("#build").click();
  expect((await download(page, page.locator("#save"))).equals(source.buffer)).toBe(true);
  await expect(page.locator("#result-title")).toHaveText("Уже подходит");
  await expect(page.locator("#compare")).toBeHidden();
  await limit.fill("-1");
  await expect(page.locator("#limit-error")).toBeVisible();
  await expect(page.locator("#build")).toBeDisabled();
  await expect(page.locator("#save[href]")).toHaveCount(0);
  await limit.clear();
  await expect(page.locator("#build")).toBeEnabled();
});

test("маски, произвольные ICC, EXIF и PNG пропускаются, остальные JPEG уменьшаются", async ({ page }) => {
  await page.goto("/#/pdf-compress");
  const base = await photographedDocument(page);
  const doc = await PDFDocument.load(base.buffer);
  const jpeg = images(doc)[0].image.getContents();
  const withMarker = (marker: number, payload: Buffer) => {
    const head = Buffer.alloc(4); head[0] = 255; head[1] = marker; head.writeUInt16BE(payload.length + 2, 2);
    return new Uint8Array(Buffer.concat([Buffer.from(jpeg.subarray(0, 2)), head, payload, Buffer.from(jpeg.subarray(2))]));
  };
  const masked = await doc.embedJpg(new Uint8Array(jpeg));
  const arbitrary = await doc.embedJpg(withMarker(0xe2, Buffer.concat([Buffer.from("ICC_PROFILE\0"), Buffer.from([1, 1]), Buffer.alloc(128)])));
  const exif = Buffer.from([69, 120, 105, 102, 0, 0, 73, 73, 42, 0, 8, 0, 0, 0, 1, 0, 18, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0]);
  const oriented = await doc.embedJpg(withMarker(0xe1, exif));
  const png = await doc.embedPng(new Uint8Array((await picture(page, 100, 100, "red")).buffer));
  for (const image of [masked, arbitrary, oriented, png]) doc.addPage([300, 400]).drawImage(image, { x: 0, y: 0, width: 100, height: 100 });
  await doc.flush();
  const maskedStream = doc.context.lookup(masked.ref);
  if (!(maskedStream instanceof PDFRawStream)) throw Error("Missing masked image");
  maskedStream.dict.set(PDFName.of("Mask"), doc.context.obj([0, 0, 0, 0, 0, 0]));
  const buffer = Buffer.from(await doc.save());
  const original = await PDFDocument.load(buffer);
  const streams = images(original);
  await page.locator("#file").setInputFiles({ ...base, buffer });
  await expect(page.locator("#source-info")).toContainText("Фото для сжатия: 1");
  await expect(page.locator("#source-info")).toContainText(`Остальные изображения: ${streams.length - 1}`);
  await page.locator("#build").click();
  const output = await download(page, page.locator("#save"));
  expect(output.length).toBeLessThan(buffer.length);
  const result = await PDFDocument.load(output);
  expect(pageContent(result)).toEqual(pageContent(original));
  expect(images(result)).toHaveLength(streams.length);
  let changed = 0;
  for (const { ref, image } of streams) {
    const next = result.context.lookup(ref);
    if (!(next instanceof PDFRawStream)) throw Error("Missing image in result");
    if (!Buffer.from(image.getContents()).equals(Buffer.from(next.getContents()))) {
      expect(image.dict.has(PDFName.of("Mask"))).toBe(false);
      expect(ref.toString()).toBe(streams[0].ref.toString());
      changed++;
    } else expect(next.dict.toString()).toBe(image.dict.toString());
  }
  expect(changed).toBe(1);
});

test("текстовый PDF без фотографий, подписанный и зашифрованный документы", async ({ page }) => {
  await page.goto("/#/pdf-compress");
  const plain = await documentFile("text.pdf", [200, 300]);
  await page.locator("#file").setInputFiles(plain);
  await page.locator("#build").click();
  expect((await download(page, page.locator("#save"))).equals(plain.buffer)).toBe(true);
  await expect(page.locator("#result-title")).toHaveText("Сжать не удалось");
  const doc = await PDFDocument.load(plain.buffer);
  const signature = doc.context.register(doc.context.obj({ Type: "Sig", ByteRange: [0, 10, 20, 30] }));
  doc.catalog.set(PDFName.of("Perms"), doc.context.obj({ DocMDP: signature }));
  const signed = { name: "signed.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
  await page.locator("#file").setInputFiles(signed);
  await expect(page.locator("#error")).toContainText("подпись");
  await expect(page.locator("#filename")).toHaveText(plain.name);
  expect((await download(page, page.locator("#save"))).equals(plain.buffer)).toBe(true);
  await page.locator("#clear").click();
  const encrypted = { name: "encrypted.pdf", mimeType: "application/pdf", buffer: readFileSync("tests/fixtures/encrypted.pdf") };
  await page.locator("#file").setInputFiles(encrypted);
  await expect(page.locator("#error")).toContainText("зашифрован");
  await expect(page.locator("#build")).toBeDisabled();
  expect((await download(page, page.locator("#original"))).equals(encrypted.buffer)).toBe(true);
});

test("отмена сжатия, повтор, очистка и возврат без устаревшей ссылки", async ({ page }) => {
  await page.goto("/#/pdf-compress");
  await page.locator("#file").setInputFiles(await photographedDocument(page));
  await expect(page.locator("#build")).toBeEnabled();
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, args, quality) {
      Reflect.set(window, "encoding", true);
      return original.call(this, value => setTimeout(() => callback(value), 700), args, quality);
    };
  });
  await page.locator("#build").click();
  await page.waitForFunction(() => Reflect.get(window, "encoding"));
  await page.locator("#cancel").click();
  await expect(page.locator("#status")).toContainText("отменена");
  await expect(page.locator("#save[href]")).toHaveCount(0);
  await page.locator("#build").click();
  const output = await download(page, page.locator("#save"));
  const originalUrl = await page.locator("#original").getAttribute("href"), resultUrl = await page.locator("#save").getAttribute("href");
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await page.goBack();
  expect((await download(page, page.locator("#save"))).equals(output)).toBe(true);
  await page.locator("#clear").click();
  await expect(page.locator("#save[href]")).toHaveCount(0);
  await expect(page.locator("#original[href]")).toHaveCount(0);
  await expect(page.locator("#choose")).toBeVisible();
  expect(await page.evaluate(async urls => Promise.all(urls.map(async url => {
    try { await fetch(url!); return true; } catch { return false; }
  })), [originalUrl, resultUrl])).toEqual([false, false]);
});

test("поиск передаёт лимит PDF, локальность сжатия и сравнения", async ({ page, context }, info) => {
  test.setTimeout(60000);
  const origin = new URL(info.project.use.baseURL!).origin;
  const allowed = new Set(["/", "/index.html", ...readdirSync("dist/assets").map(name => "/assets/" + name)]);
  const requests: string[] = [], blocked: string[] = [];
  await context.route("**/*", route => {
    const request = route.request(), url = new URL(request.url());
    if (["blob:", "data:"].includes(url.protocol)) return route.continue();
    if (request.method() !== "GET" || url.origin !== origin || url.search || !allowed.has(url.pathname)) { blocked.push(url.href); return route.abort(); }
    requests.push(url.pathname); return route.continue();
  });
  await page.goto("/#/tools");
  await page.getByRole("searchbox").fill("сжать pdf до 2 МБ");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("article").getByRole("link")).toContainText("2000 КБ");
  await page.getByRole("article").getByRole("link").press("Enter");
  await expect(page.locator("#pdf-limit")).toHaveValue("2000");
  await page.locator("#pdf-limit").clear();
  const source = await photographedDocument(page);
  const doc = await PDFDocument.load(source.buffer);
  doc.addJavaScript("probe", "globalThis.pdfDocumentScriptExecuted = true;");
  await page.locator("#file").setInputFiles({ ...source, name: "PRIVATE_PDF.pdf", buffer: Buffer.from(await doc.save()) });
  await page.locator("#build").click();
  await expect(page.locator("#compare")).toBeVisible({ timeout: 25000 });
  expect(requests.some(p => /thumbnails-|pdf\.worker\.min-/.test(p))).toBe(false);
  await page.getByRole("button", { name: "Сравнить до и после" }).click();
  await expect(page.locator("#comparison canvas")).toHaveCount(2, { timeout: 25000 });
  await page.keyboard.press("Escape");
  expect(requests.some(p => /thumbnails-/.test(p))).toBe(true);
  expect(requests.some(p => /pdf\.worker\.min-/.test(p))).toBe(true);
  expect(blocked).toEqual([]);
  expect(requests.some(p => p.includes("PRIVATE"))).toBe(false);
  expect(await page.evaluate(() => Reflect.has(window, "pdfDocumentScriptExecuted"))).toBe(false);
  expect(JSON.stringify(await context.storageState({ indexedDB: true }))).not.toContain("PRIVATE");
});
