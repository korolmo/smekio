import { test, expect, type Page } from "./browser";
import { download, picture } from "./files";

async function sample(page: Page, scale = 1) {
  const data = await page.evaluate(scale => {
    const canvas = document.createElement("canvas");
    canvas.width = 640 * scale; canvas.height = 480 * scale;
    const c = canvas.getContext("2d")!;
    c.scale(scale, scale);
    c.fillStyle = "#b3e4ed"; c.fillRect(0, 0, 640, 480);
    const fill = c.createRadialGradient(265, 172, 12, 307, 218, 180);
    fill.addColorStop(0, "#ffe487"); fill.addColorStop(0.45, "#ff8c17"); fill.addColorStop(1, "#b73108");
    c.fillStyle = fill; c.beginPath(); c.arc(320, 236, 148, 0, Math.PI * 2); c.fill();
    c.clearRect(310, 226, 20, 20);
    return canvas.toDataURL().split(",")[1];
  }, scale);
  return { name: "PRIVATE-sample.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

async function pixels(page: Page, bytes: Buffer) {
  expect(bytes.toString("ascii", 1, 4)).toBe("PNG");
  return page.evaluate(async data => {
    const img = new Image();
    img.src = "data:image/png;base64," + data;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const pixel = (x: number, y: number) => [...ctx.getImageData(x * img.width / 640, y * img.height / 480, 1, 1).data];
    return { size: [img.width, img.height], corner: pixel(6, 6), object: pixel(270, 218), hole: pixel(320, 236) };
  }, bytes.toString("base64"));
}

test("удаление фона работает локально по команде, сохраняет размер и исходную прозрачность", async ({ page, context }, info) => {
  test.setTimeout(120000);
  const local = new URL(info.project.use.baseURL!).origin;
  const requests: string[] = [], blocked: string[] = [];
  await context.route("**/*", route => {
    const request = route.request(), url = new URL(request.url());
    if (["blob:", "data:"].includes(url.protocol)) return route.continue();
    if (url.origin !== local || request.method() !== "GET" || url.search) {
      blocked.push(url.href); return route.abort();
    }
    requests.push(url.pathname); return route.continue();
  });
  await page.goto("/#/remove-bg");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Убрать фон");
  await page.locator("#file").setInputFiles(await sample(page));
  const apply = page.locator("#apply"), save = page.locator("#save");
  await expect(apply).toBeEnabled();
  expect(requests.some(r => /onnx|\.wasm$/.test(r))).toBe(false);
  await apply.press("Enter");
  await expect(save).toBeVisible({ timeout: 30000 });
  await expect(save).toBeEnabled();
  expect(requests.filter(r => r.endsWith(".onnx"))).toHaveLength(1);
  const transparent = await pixels(page, await download(page, save));
  expect(transparent.size).toEqual([640, 480]);
  expect(transparent.corner[3]).toBeLessThan(5);
  expect(transparent.object[3]).toBeGreaterThan(240);
  expect(transparent.hole[3]).toBe(0);
  await page.getByRole("button", { name: "Оригинал", exact: true }).click();
  await page.getByRole("button", { name: "Результат", exact: true }).click();
  await page.getByRole("radio", { name: "Белый" }).check();
  const white = await pixels(page, await download(page, save));
  expect(white.corner).toEqual([255, 255, 255, 255]);
  expect(white.hole).toEqual([255, 255, 255, 255]);
  expect(white.object[0]).toBeGreaterThan(160);
  expect(white.object[2]).toBeLessThan(150);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 780 });
    await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole("link", { name: "Все инструменты", exact: true }).click();
  await page.goBack();
  await expect(save).toBeVisible();
  await page.locator("#clear").click();
  await expect(save).toBeHidden();
  await expect(page.locator("#choose")).toBeFocused();
  expect(requests.filter(r => r.endsWith(".onnx"))).toHaveLength(1);
  expect(blocked).toEqual([]);
  expect(JSON.stringify(await context.storageState({ indexedDB: true }))).not.toContain("PRIVATE");
});

test("кисть стирает и возвращает детали, отмена и отклонённая замена сохраняют правки", async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 840 });
  await page.goto("/#/remove-bg");
  await page.locator("#file").setInputFiles(await sample(page));
  await page.locator("#apply").click();
  const edit = page.getByRole("button", { name: "Подправить края" });
  await expect(page.locator("#save")).toBeVisible({ timeout: 30000 });
  await edit.click({ timeout: 4000 });
  const canvas = page.locator("#preview");
  const box = (await canvas.boundingBox())!;
  const click = () => canvas.click({ position: { x: box.width * 270 / 640, y: box.height * 218 / 480 } });
  const alpha = async () => (await pixels(page, await download(page, page.locator("#save")))).object[3];
  await click();
  expect(await alpha()).toBe(0);
  await page.getByRole("button", { name: "Вернуть", exact: true }).click();
  await click();
  expect(await alpha()).toBe(255);
  await page.getByRole("button", { name: "Отменить штрих" }).click();
  expect(await alpha()).toBe(0);
  page.once("dialog", dialog => dialog.dismiss());
  await page.locator("#file").setInputFiles(await picture(page, 180, 160, "red", "replace.png"));
  await expect(page.locator("#filename")).toHaveText("PRIVATE-sample.png");
  await page.getByRole("button", { name: "Отменить штрих" }).click();
  expect(await alpha()).toBeGreaterThan(240);
  await canvas.press("Home");
  await canvas.press("Space");
  const copy = await pixels(page, await download(page, page.locator("#save")));
  expect(copy.corner[3]).toBe(255);
  expect(copy.hole[3]).toBe(0);
  await page.getByRole("button", { name: "Отменить штрих" }).click();
  await page.locator("#clear").click();
  await expect(page.locator("#choose")).toBeVisible();
});

test("отмена, сбой модели и повтор с тем же фото, замена сбрасывает результат", async ({ page, context }) => {
  test.setTimeout(120000);
  await page.goto("/#/remove-bg");
  await expect(page.locator("#choose")).toBeVisible();
  await page.locator("#file").setInputFiles(await sample(page));
  await page.locator("#apply").click();
  await page.locator("#cancel").click();
  await expect(page.locator("#status")).toContainText("отмен");
  await context.route(/\.onnx$/, route => route.abort());
  await page.locator("#apply").click();
  await expect(page.locator("#error")).toContainText("модель", { timeout: 30000 });
  await context.unroute(/\.onnx$/);
  await page.locator("#apply").click();
  await expect(page.locator("#save")).toBeVisible({ timeout: 30000 });
  await page.locator("#file").setInputFiles(await picture(page, 180, 160, "red", "new.png"));
  await expect(page.locator("#save")).toBeHidden();
  await expect(page.locator("#apply")).toBeEnabled();
});

test("из вырезанного фото в карточку товара сохраняются кисть и работа при отказе", async ({ page, context }) => {
  test.setTimeout(120000);
  let models = 0;
  await context.route("**/*.onnx", route => { models++; return route.continue(); });
  await page.setViewportSize({ width: 390, height: 840 });
  await page.goto("/#/remove-bg");
  await page.locator("#file").setInputFiles(await sample(page, 3));
  await page.locator("#apply").click();
  await expect(page.locator("#save")).toBeVisible({ timeout: 30000 });
  await page.getByRole("button", { name: "Подправить края" }).click();
  const canvas = page.locator("#preview");
  for (let i = 0; i < 4; i++) await canvas.press("ArrowLeft");
  for (let i = 0; i < 2; i++) await canvas.press("ArrowUp");
  await canvas.press("Space");
  await page.getByRole("radio", { name: "Белый" }).check();
  const transfer = page.getByRole("button", { name: "Создать карточку товара" });
  await expect(transfer).toBeVisible({ timeout: 3000 });
  // Observe the actual PNG dimensions at the browser decoder boundary.
  await page.evaluate(() => {
    const decode = window.createImageBitmap;
    window.createImageBitmap = new Proxy(decode, {
      async apply(target, receiver, args) {
        const bitmap: ImageBitmap = await Reflect.apply(target, receiver, args);
        if (args[0] instanceof File && args[0].name.endsWith("-без-фона.png"))
          document.documentElement.dataset.transferredSize = `${bitmap.width} × ${bitmap.height}`;
        return bitmap;
      },
    });
  });
  await transfer.press("Enter");
  await expect.poll(async () => page.evaluate(() => ({
    heading: document.querySelector("main h1")?.textContent,
    status: document.querySelector("main #status")?.textContent,
    error: document.querySelector("main #error")?.textContent,
    notice: document.querySelector("#notice:not([hidden])")?.textContent,
  })), { timeout: 35000 }).toMatchObject({ heading: "Фото товаров" });
  await expect(page.getByLabel("Готовый прозрачный PNG")).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-transferred-size", "1920 × 1440");
  await expect(page.locator("#count")).toHaveText("Фото: 1 из 10");
  await page.getByLabel("Холст").selectOption("square");
  await page.getByLabel("Поля, %").fill("20");
  await page.getByRole("button", { name: "Подготовить карточки" }).press("Enter");
  const save = page.getByRole("button", { name: "Скачать PNG", exact: true });
  await expect(save).toBeEnabled();
  const bytes = await download(page, save);
  const card = await page.evaluate(async data => {
    const img = new Image(); img.src = "data:image/png;base64," + data; await img.decode();
    const canvas = document.createElement("canvas"); canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext("2d")!; ctx.drawImage(img, 0, 0);
    const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data];
    return { size: [canvas.width, canvas.height], erased: pixel(480, 556), object: pixel(700, 600), corner: pixel(0, 0) };
  }, bytes.toString("base64"));
  expect(card.size).toEqual([1200, 1200]);
  expect(card.erased).toEqual([255, 255, 255, 255]);
  expect(card.corner).toEqual([255, 255, 255, 255]);
  expect(card.object[2]).toBeLessThan(150);
  expect(models).toBe(1);
  await page.getByRole("link", { name: "Вернуться к удалению фона" }).click();
  await expect(transfer).toBeVisible();
  await expect(transfer).toBeFocused();
  await page.getByRole("radio", { name: "Прозрачный" }).check();
  const edited = await pixels(page, await download(page, page.locator("#save")));
  expect(edited.size).toEqual([1920, 1440]);
  expect(edited.object[3]).toBe(0);
  // Hold the real encoder callback briefly so cancellation can be tested reliably.
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      HTMLCanvasElement.prototype.toBlob = encode;
      document.documentElement.dataset.encoding = "started";
      encode.call(this, blob => setTimeout(() => callback(blob), 1500), type, quality);
    };
  });
  await transfer.click();
  await expect(page.locator("html")).toHaveAttribute("data-encoding", "started");
  await page.locator("#cancel").click();
  await expect(page.locator("#status")).toContainText("отменена");
  await expect(transfer).toBeEnabled();
  page.once("dialog", dialog => dialog.dismiss());
  await transfer.click();
  await expect(page.locator("#status")).toContainText("Передача не выполнена", { timeout: 35000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Убрать фон");
  await page.goForward();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Фото товаров");
  await expect(save).toBeEnabled();
  expect(await download(page, save)).toEqual(bytes);
  await expect(page.getByLabel("Поля, %")).toHaveValue("20");
  expect(models).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.goBack();
  await expect(transfer).toBeVisible();
  await page.getByRole("button", { name: "Подправить края" }).click();
  await page.locator("#brush-size").press("End");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  for (const fraction of [0.08, 0.3, 0.5, 0.7, 0.92]) {
    await page.mouse.move(box.x + 1, box.y + box.height * fraction);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 1, box.y + box.height * fraction);
    await page.mouse.up();
  }
  page.once("dialog", dialog => dialog.accept());
  await transfer.click();
  await expect(page.locator("#notice")).toContainText("нет видимого объекта", { timeout: 35000 });
  await expect(transfer).toBeEnabled();
  await page.goForward();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Фото товаров");
  await expect(save).toBeEnabled();
  expect(await download(page, save)).toEqual(bytes);
  expect(models).toBe(1);
  await page.goBack();
  await expect(transfer).toBeVisible();
  await page.getByRole("button", { name: "Подправить края" }).click();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Отменить штрих" }).click();
  page.once("dialog", dialog => dialog.accept());
  await transfer.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Фото товаров", { timeout: 35000 });
  await expect(save).toHaveCount(0);
  await expect(page.getByLabel("Готовый прозрачный PNG")).toBeChecked();
  await expect(page.getByLabel("Поля, %")).toHaveValue("20");
  await page.getByRole("button", { name: "Подготовить карточки" }).click();
  await expect(save).toBeEnabled({ timeout: 35000 });
  expect(models).toBe(1);
});
