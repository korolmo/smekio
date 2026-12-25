import { test, expect } from "./browser";
import { documentFile, download, picture } from "./files";
import { readdirSync, readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
const assets = readdirSync("dist/assets");
const allowed = new Set(["/", "/index.html", ...assets.map((x) => "/assets/" + x)]);
for (const [id, title] of [
  ["tools", "Что хотите сделать?"],
  ["compress", "Сжать фото"],
  ["photo-pdf", "Фото в PDF"],
  ["measure", "Размеры на фото"],
  ["resize", "Изменить размер и формат"],
  ["hide", "Скрыть данные"],
  ["scanner", "Сканер"],
  ["pdf-merge", "Объединить PDF"],
  ["pdf-split", "Разделить PDF"],
  ["pdf-compress", "Сжать PDF"],
  ["requirements", "Фото по требованиям"],
  ["ocr", "Распознать текст"],
  ["remove-bg", "Убрать фон"],
  ["products", "Фото товаров"],
]) {
  test("статический вход, reload, приватность " + id, async ({ page, context }, info) => {
    test.setTimeout(45000);
    const local = new URL(info.project.use.baseURL!).origin;
    const blocked: string[] = [],
      requests: string[] = [];
    await context.route("**/*", (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (["blob:", "data:"].includes(url.protocol)) return route.continue();
      if (
        request.method() !== "GET" ||
        url.origin !== local ||
        url.search ||
        !allowed.has(url.pathname)
      ) {
        blocked.push(url.href);
        return route.abort();
      }
      requests.push(url.pathname);
      return route.continue();
    });
    page.on("websocket", (ws) => blocked.push(ws.url()));
    await page.goto("/#/" + id);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    expect(requests.some((r) => r.includes("lighthouse"))).toBe(false);
    const modules = new Set(requests.filter((p) => p.includes("/screen-") && p.endsWith(".js")));
    expect(modules.size).toBe(id === "tools" ? 0 : 1);
    if (id === "tools") {
      await page.getByRole("link", { name: "Сжать фото", exact: true }).click();
      await expect(page.locator("#choose")).toBeVisible();
    }
    await page.waitForLoadState("networkidle");
    requests.length = 0;
    const readyPdf = id === "pdf-merge" || id === "pdf-split" || id === "pdf-compress";
    if (id === "ocr") {
      await page.locator("#file").setInputFiles(await documentFile("PRIVATE_SOURCE.pdf", [200, 300]));
      await page.locator("#start").click();
      await expect(page.locator("#ocr-output")).toHaveValue("Page 200\n\nPage 300");
      expect((await download(page, page.locator("#save"))).toString("utf8")).toBe("Page 200\n\nPage 300");
      expect(requests.some(path => /tesseract|traineddata|worker\.min-.*\.js$/.test(path) && !path.includes("pdf.worker"))).toBe(false);
    } else if (readyPdf) {
      const files = [await documentFile("PRIVATE_SOURCE.pdf", [200, 300])];
      if (id === "pdf-merge") files.push(await documentFile("PRIVATE_SECOND.pdf", [400]));
      await page.locator("#file").setInputFiles(files);
      await page.locator("#build").click();
      const bytes = await download(page, page.locator("#save"));
      expect(bytes.subarray(0, 4).toString()).toBe("%PDF");
      if (id === "pdf-compress") expect(bytes.equals(files[0].buffer)).toBe(true);
    } else {
      const file = await picture(page, 320, 200, "red", "PRIVATE_SOURCE.png");
      file.buffer = Buffer.concat([file.buffer, Buffer.from("PRIVATE_TAG")]);
      await page.locator("#file").setInputFiles(file);
      if (id === "remove-bg") {
        await expect(page.locator("#apply")).toBeEnabled();
        await expect(page.locator("#filename")).toHaveText("PRIVATE_SOURCE.png");
        expect(requests.some(p => /\.onnx$|\.wasm$|ort-wasm/.test(p))).toBe(false);
      } else if (id === "products") {
        await expect(page.locator("#apply")).toBeEnabled();
        expect(requests.some(p => /\.onnx$|\.wasm$|ort-wasm/.test(p))).toBe(false);
      } else if (id === "measure") {
        await page.locator("#save").click();
        expect((await download(page, page.locator("#download"))).readUInt16BE()).toBe(0xffd8);
      } else if (id === "scanner") {
        await page.locator("#rectify").click();
        await expect(page.locator("#send-pdf")).toBeVisible();
      } else if (id === "hide") {
        const area = page.getByRole("application");
        for (const key of ["Home", "Enter", "End", "Enter"]) await area.press(key);
        await page.locator("#apply").click();
        const png = await download(page, page.locator("#save"));
        expect(png.includes(Buffer.from("PRIVATE"))).toBe(false);
      } else if (id === "requirements") {
        await page.locator("#apply").click();
        const original = await download(page, page.locator("#save"));
        expect(original.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
        expect(original.equals(file.buffer)).toBe(true);
        await page.getByRole("textbox", { name: "Условия одной строкой" }).fill("JPG 320×200 до 300 КБ");
        await page.getByRole("button", { name: "Применить", exact: true }).click();
        await expect(page.locator("#save")).toBeHidden();
        await page.locator("#apply").click();
        const jpeg = await download(page, page.locator("#save"));
        expect(jpeg.readUInt16BE()).toBe(0xffd8);
        expect(jpeg.length).toBeLessThanOrEqual(300000);
        expect(jpeg.includes(Buffer.from("PRIVATE"))).toBe(false);
      } else if (id === "photo-pdf") {
        await page.locator("#build").click();
        expect((await download(page, page.locator("#save"))).subarray(0, 4).toString()).toBe("%PDF");
      } else {
        await page.locator("#apply").click();
        expect((await download(page, page.locator("#save"))).equals(file.buffer)).toBe(true);
      }
    }
    if (id === "ocr") expect(requests.every(path => /\/assets\/(?:pdf\.worker\.min-[\w-]+\.mjs|thumbnails-[\w-]+\.js|[\w-]+\.(?:pfb|ttf|bcmap))$/.test(path))).toBe(true);
    else if (readyPdf) expect(requests.every(path => /^\/assets\/worker-[\w-]+\.js$/.test(path))).toBe(true);
    else expect(requests).toEqual([]);
    expect(blocked).toEqual([]);
    expect(page.url()).not.toContain("PRIVATE");
    const storage = await context.storageState({ indexedDB: true });
    expect(storage.cookies).toEqual([]);
    expect(storage.origins).toHaveLength(1);
    expect(storage.origins[0].localStorage.map((v) => v.name)).toEqual(["smekio.preferences.v1"]);
    expect(JSON.stringify(storage)).not.toContain("PRIVATE");
    expect(
      await page.evaluate(async () => [
        history.state,
        sessionStorage.length,
        (await caches.keys()).length,
        (await navigator.serviceWorker.getRegistrations()).length,
      ]),
    ).toEqual([id === "tools" ? { n: 1 } : null, 0, 0, 0]);
  });
}
test("миниатюры PDF загружаются по запросу и используют только локальные ресурсы", async ({ page, context }, info) => {
  const origin = new URL(info.project.use.baseURL!).origin;
  const requests: string[] = [], blocked: string[] = [];
  await context.route("**/*", route => {
    const request = route.request(), url = new URL(request.url());
    if (["blob:", "data:"].includes(url.protocol)) return route.continue();
    if (request.method() !== "GET" || url.origin !== origin || url.search || !allowed.has(url.pathname)) {
      blocked.push(url.href);
      return route.abort();
    }
    requests.push(url.pathname);
    return route.continue();
  });
  await page.goto("/#/pdf-split");
  const file = await documentFile("PRIVATE_SOURCE.pdf", [200, 300]);
  const input = await PDFDocument.load(file.buffer);
  input.addJavaScript("probe", "globalThis.pdfDocumentScriptExecuted = true;");
  await page.locator("#file").setInputFiles({ ...file, buffer: Buffer.from(await input.save()) });
  await expect(page.locator("#build")).toBeEnabled();
  expect(requests.some(p => /thumbnails-|pdf\.worker\.min-/.test(p))).toBe(false);
  await page.getByRole("button", { name: "Визуальный выбор" }).click();
  await expect(page.locator("#visual-pages canvas").first()).toHaveAttribute("data-ready", "true", { timeout: 20000 });
  expect(requests.some(p => /thumbnails-/.test(p))).toBe(true);
  expect(requests.some(p => /pdf\.worker\.min-/.test(p))).toBe(true);
  await page.locator("#build").click();
  expect((await download(page, page.locator("#save"))).subarray(0, 4).toString()).toBe("%PDF");
  expect(blocked).toEqual([]);
  expect(await page.evaluate(() => Reflect.has(window, "pdfDocumentScriptExecuted"))).toBe(false);
  expect(requests.some(p => p.includes("PRIVATE"))).toBe(false);
  expect(JSON.stringify(await context.storageState({ indexedDB: true }))).not.toContain("PRIVATE");
});

test("состав сборки и граф импортов", async () => {
  expect(readdirSync("dist").sort()).toEqual(["BACKGROUND-LICENSES.txt", "Manrope-OFL.txt", "OCR-LICENSES.txt", "PDF-LICENSES.txt", "assets", "index.html"]);
  for (const resource of [/^u2netp-[\w-]+\.onnx$/, /^ort-wasm-simd-threaded-[\w-]+\.wasm$/, /^ort-wasm-simd-threaded-[\w-]+\.mjs$/])
    expect(assets.filter(name => resource.test(name))).toHaveLength(1);
  for (const resource of [/^eng\.traineddata-.*\.gz$/, /^rus\.traineddata-.*\.gz$/, /^tesseract-core-lstm\.wasm-.*\.js$/, /^worker\.min-.*\.js$/]) {
    expect(assets.filter(name => resource.test(name))).toHaveLength(1);
  }
  for (const name of ["../index.html", ...assets.filter((f) => /\.(css|m?js)$/.test(f))]) {
    const body = readFileSync("dist/assets/" + name, "utf8");
    expect(body).not.toMatch(
      /@vite\/client|openCompressedPhoto|legacyOpen|iframe|127\.0\.0\.1|\/docs\/|\/reference\/|\.spec\.ts/,
    );
    for (const match of body.matchAll(/(?:\.\/|\/assets\/)([\w-]+\.(?:png|webp|m?js|css|ttf))/g))
      expect(assets).toContain(match[1]);
  }
});

test("ошибка загрузки инструмента и повтор без потери работы", async ({ page }) => {
  await page.goto("/#/tools");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Что хотите сделать?");
  const modulePath = /\/screen-[\w-]+\.js$/;
  await page.route(modulePath, (r) => r.abort());
  await page.getByRole("region", { name: "Фото", exact: true }).getByRole("button", { name: "Ещё действия · 5" }).click();
  await page.getByRole("link", { name: "Размеры на фото", exact: true }).click();
  await expect(page.locator("#notice")).toContainText("Не удалось");
  await page.unroute(modulePath);
  await page.getByRole("button", { name: "Повторить" }).click();
  await expect(page.locator("#start")).toBeVisible();
});
