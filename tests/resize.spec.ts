import { test, expect, type Page } from "./browser";
import { download, picture } from "./files";

async function pixels(page: Page, bytes: Buffer) {
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(data)]));
    const canvas = document.createElement("canvas");
    const w = canvas.width = image.width, h = canvas.height = image.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    image.close();
    return { w, h, corners: [[0, 0], [w-1, 0], [0, h-1], [w-1, h-1]].map(
      ([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)
    ) };
  }, [...bytes]);
}

test("из мастерской — ширина 1200, весь кадр 2400 × 1600 в скачанном PNG", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("region", { name: "Фото", exact: true }).getByRole("button", { name: "Ещё действия · 5" }).click();
  const link = page.getByRole("link", { name: "Изменить размер и формат", exact: true });
  await expect(link).toBeVisible();
  await link.click();
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = 1600;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 2400, 1600);
    ["red", "lime", "blue", "black"].forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(i % 2 ? 2360 : 0, i < 2 ? 0 : 1560, 40, 40);
    });
    return canvas.toDataURL().split(",")[1];
  });
  await page.locator("#file").setInputFiles({
    name: "края.png", mimeType: "image/png", buffer: Buffer.from(data, "base64")
  });
  await expect(page.getByLabel("Ширина, px")).toHaveValue("2400");
  await page.getByLabel("Ширина, px").fill("1200");
  await expect(page.getByLabel("Высота, px")).toHaveValue("800");
  await page.getByRole("button", { name: "Создать копию" }).click();
  const file = await download(page, page.getByRole("link", { name: "Скачать копию" }));
  expect(file.readUInt32BE()).toBe(0x89504e47);
  expect(await pixels(page, file)).toEqual({ w: 1200, h: 800, corners: [
    [255,0,0,255], [0,255,0,255], [0,0,255,255], [0,0,0,255]
  ] });
});

test("малый PNG после уменьшения доступен при задержке кодера", async ({ page }) => {
  await page.goto("/#/resize");
  await page.locator("#file").setInputFiles(await picture(page));
  await page.locator("#width").fill("120");
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = () => {}; });
  await page.locator("#apply").press("Enter");
  const save = page.locator("#save");
  await expect(save).toBeVisible();
  const png = await download(page, save);
  expect(png.readUInt32BE()).toBe(0x89504e47);
  expect(await pixels(page, png)).toMatchObject({ w: 120, h: 80 });
});

test("ввод высоты до файла, округление от оригинала и пределы размера", async ({ page }) => {
  await page.goto("/#/resize");
  const width = page.getByLabel("Ширина, px"), height = page.getByLabel("Высота, px");
  await expect(height).toBeVisible();
  await height.fill("100");
  await page.locator("#file").setInputFiles(await picture(page, 301, 200));
  await expect(width).toHaveValue("151");
  await width.fill("301");
  await expect(height).toHaveValue("200");
  for (const value of ["", "0", "1.5", "-1", "1e2", "8193", "6000"]) {
    await width.fill(value);
    await expect(page.locator("#apply")).toBeDisabled();
  }
  await height.fill("50");
  await expect(width).toHaveValue("75");
  await page.locator("#apply").click();
  expect(await pixels(page, await download(page, page.locator("#save")))).toMatchObject({w:75,h:50});
});

test("прозрачность в PNG, согласие на белый JPG и возврат к байтам оригинала", async ({ page }) => {
  await page.goto("/#/resize");
  const format = page.getByLabel("Формат копии");
  await expect(format).toBeVisible();
  await format.selectOption("jpeg");
  const file = await picture(page, 300, 200, "rgba(255,0,0,0.5)");
  await page.locator("#file").setInputFiles(file);
  const agree = page.getByRole("checkbox", { name: /белый фон/ });
  await expect(agree).toBeVisible();
  await expect(page.locator("#apply")).toBeDisabled();
  await agree.check();
  await page.locator("#apply").click();
  const jpg = await download(page, page.locator("#save"));
  expect(jpg.readUInt16BE()).toBe(0xffd8);
  const [red, green, blue, alpha] = (await pixels(page, jpg)).corners[0];
  expect(red).toBeGreaterThan(250);
  expect(Math.abs(green-128)+Math.abs(blue-128)).toBeLessThan(8);
  expect(alpha).toBe(255);
  await format.selectOption("png");
  await expect(page.locator("#save[href]")).toHaveCount(0);
  await page.getByLabel("Ширина, px").fill("150");
  await page.locator("#apply").click();
  const png = await download(page, page.locator("#save"));
  expect((await pixels(page, png)).corners[0][3]).toBeCloseTo(128, -1);
  await format.selectOption("jpeg");
  await expect(agree).not.toBeChecked();
  await page.getByRole("button", { name: "Сбросить параметры" }).click();
  await page.locator("#apply").click();
  expect((await download(page, page.locator("#save"))).equals(file.buffer)).toBe(true);
});
test("передача одной готовой копии, повтор и отказ от замены из серии", async ({ page }) => {
  await page.goto("/#/compress");
  const file = await picture(page, 300, 180, "red");
  await page.locator("#file").setInputFiles(file);
  await page.locator("#format").selectOption("jpeg");
  await page.locator("#apply").click();
  const jpg = await download(page, page.locator("#save"));
  const transfer = page.getByRole("button", { name: /Изменить размер и формат/ });
  await expect(transfer).toBeVisible();
  await transfer.click();
  await expect(page).toHaveURL(/#\/resize$/);
  await page.locator("#apply").click();
  expect((await download(page, page.locator("#save"))).equals(jpg)).toBe(true);
  await page.locator("#width").fill("100");
  await page.locator("#apply").click();
  const copy = await download(page, page.locator("#save"));
  await page.getByRole("link", { name: "Вернуться к сжатию" }).click();
  await expect(transfer).toBeFocused();
  await transfer.click();
  expect((await download(page, page.locator("#save"))).equals(copy)).toBe(true);
  await page.goBack();
  await page.locator("#clear").click();
  await page.locator("#file").setInputFiles([file, await picture(page, 211, 140, "blue")]);
  await page.locator("#batchApply").click();
  const zip = await download(page, page.locator("#batchZip"));
  page.once("dialog", d => d.dismiss());
  await transfer.nth(1).click();
  await expect(page.locator("#notice")).toContainText("отменена");
  await page.goForward();
  expect((await download(page, page.locator("#save"))).equals(copy)).toBe(true);
  await page.goBack();
  page.once("dialog", d => d.accept());
  await transfer.nth(1).click();
  await expect(page.locator("#width")).toHaveValue("211");
  await expect(page.locator("#save[href]")).toHaveCount(0);
  await page.goBack();
  expect((await download(page, page.locator("#batchZip"))).equals(zip)).toBe(true);
});

test("недавние после перезагрузки возвращают инструмент без фото", async ({ page }) => {
  await page.goto("/#/resize");
  await page.locator("#file").setInputFiles(await picture(page));
  await page.locator("#apply").click();
  await expect(page.locator("#save")).toBeVisible();
  await page.locator("header a").first().click();
  await page.reload();
  await page.locator("#recent").click();
  const recent = page.locator('article a[href="#/resize"]');
  await expect(recent).toBeVisible();
  await recent.click();
  await expect(page.locator("#choose")).toBeVisible();
  await expect(page.locator("#save[href]")).toHaveCount(0);
});
test("поздняя запись после отмены и очистки не возвращает файл и освобождает Canvas", async ({ page }) => {
  await page.goto("/#/resize");
  await page.locator("#file").setInputFiles(await picture(page));
  await expect(page.locator("#width")).toHaveValue("300");
  await page.locator("#width").fill("120");
  for (const clear of [false, true]) {
    await page.evaluate(() => {
      const encode = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
        HTMLCanvasElement.prototype.toBlob = encode;
        Reflect.set(window, "surface", this);
        encode.call(this, blob => Reflect.set(window, "finish", () => callback(blob)), ...args);
      };
    });
    await page.locator("#apply").click();
    await page.waitForFunction(() => Reflect.has(window, "finish"));
    if (clear) {
      page.once("dialog", d => d.accept());
      await page.locator("#clear-session").click();
    } else await page.locator("#cancel").click();
    await page.evaluate(() => {
      Reflect.get(window, "finish")();
      Reflect.deleteProperty(window, "finish");
    });
    await expect.poll(() => page.evaluate(() => Reflect.get(window, "surface").width)).toBe(0);
    await expect(page.locator("#save[href]")).toHaveCount(0);
    if (!clear) {
      await expect(page.locator("#width")).toHaveValue("120");
      await expect(page.locator("#status")).toContainText("отменена");
    }
  }
  await expect(page.locator("#choose")).toBeVisible();
  await expect(page.locator("#width")).toHaveValue("");
  await expect(page.locator("#view img[src]")).toHaveCount(0);
});

test("ошибка замены и возврат сохраняют копию, удаление освобождает URL", async ({ page }) => {
  await page.goto("/#/resize");
  await page.locator("#file").setInputFiles(await picture(page, 300, 180));
  await expect(page.locator("#width")).toHaveValue("300");
  await page.locator("#width").fill("100");
  await page.locator("#apply").click();
  const copy = await download(page, page.locator("#save"));
  page.once("dialog", d => d.accept());
  await page.locator("#file").setInputFiles({name:"broken.png", mimeType:"image/png", buffer:Buffer.alloc(10)});
  await expect(page.locator("#error")).toBeVisible();
  const url = await page.locator("#save").getAttribute("href");
  await page.locator("header a").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Что хотите сделать?");
  const released = (u: string) => page.evaluate(src => fetch(src).then(() => false, () => true), u);
  expect(await released(url!)).toBe(true);
  await page.goBack();
  expect((await download(page, page.locator("#save"))).equals(copy)).toBe(true);
  const current = await page.locator("#save").getAttribute("href");
  expect(await page.locator("#view img").getAttribute("src")).toBe(current);
  await page.locator("#remove").click();
  expect(await released(current!)).toBe(true);
  await expect(page.locator("#choose")).toBeFocused();
  await expect(page.locator("#save[href]")).toHaveCount(0);
});

test("ориентация EXIF применяется один раз при смене формата", async ({ page }) => {
  await page.goto("/#/resize");
  const file = await picture(page, 120, 80, "blue", "a.jpg", "image/jpeg");
  const exif = Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000600000000000000", "hex");
  file.buffer = Buffer.concat([file.buffer.subarray(0, 2), exif, file.buffer.subarray(2)]);
  await page.locator("#file").setInputFiles(file);
  await expect(page.locator("#width")).toHaveValue("80");
  await page.locator("#height").fill("60");
  await page.locator("#format").selectOption("png");
  await page.locator("#apply").click();
  const png = await download(page, page.locator("#save"));
  expect(png.readUInt32BE()).toBe(0x89504e47);
  expect(await pixels(page, png)).toMatchObject({ w: 40, h: 60 });
});

test("на экране 320 px заголовок помещается в две строки", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/#/resize");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();
  const lines = await heading.evaluate(async (el) => {
    await document.fonts.ready;
    return Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
  });
  expect(lines).toBeLessThanOrEqual(2);
});
