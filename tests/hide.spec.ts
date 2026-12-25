import { test, expect, type Page } from "./browser";
import { download, picture } from "./files";

function checkPng(bytes: Buffer) {
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  let offset = 8;
  const chunks = [];
  while (offset < bytes.length) {
    const kind = bytes.toString("ascii", offset + 4, offset + 8);
    chunks.push(kind);
    offset += 12 + bytes.readUInt32BE(offset);
    if (kind === "IEND") break;
  }
  expect(offset).toBe(bytes.length);
  expect(chunks.at(-1)).toBe("IEND");
  expect(chunks.filter(k => !["IHDR","IDAT","IEND"].includes(k))).toEqual([]);
}

async function drag(page: Page, x: number, y: number, endX: number, endY: number) {
  const canvas = page.locator("canvas");
  await expect(canvas).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + x * box.width, box.y + y * box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + endX * box.width, box.y + endY * box.height, { steps: 4 });
  await page.mouse.up();
}

test("из мастерской — закрыть номер на фото и скачать непрозрачную копию", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("region", { name: "Фото", exact: true }).getByRole("button", { name: "Ещё действия · 5" }).click();
  const link = page.getByRole("link", { name: "Скрыть данные", exact: true });
  await expect(link).toBeVisible();
  await link.click();
  const data = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 400;
    c.height = 200;
    const g = c.getContext("2d")!;
    g.fillStyle = "#05a";
    g.fillRect(0, 0, 400, 200);
    g.clearRect(120, 80, 160, 40);
    g.fillStyle = "white";
    g.font = "32px sans-serif";
    g.fillText("А 042", 140, 110);
    return c.toDataURL().split(",")[1];
  });
  const original = Buffer.from(data, "base64");
  await page.locator("#file").setInputFiles({ name: "А 042.png", mimeType: "image/png", buffer: original });
  await drag(page, .25, .35, .75, .65);
  await page.getByRole("button", { name: "Создать копию" }).click();
  const saved = await download(page, page.getByRole("link", { name: "Скачать копию" }));
  checkPng(saved);
  const result = await page.evaluate(async (data) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(data)]));
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const g = canvas.getContext("2d")!;
    g.drawImage(image, 0, 0);
    image.close();
    const pixels = g.getImageData(0, 0, 400, 200).data;
    let wrong = 0;
    for (let y = 0; y < 200; y++) for (let x = 0; x < 400; x++) {
      const covered = x >= 102 && x < 298 && y >= 72 && y < 128;
      if (!covered && x >= 98 && x < 302 && y >= 68 && y < 132) continue;
      const i = (y * 400 + x) * 4;
      if (pixels[i] || pixels[i+1] !== (covered ? 0 : 85) ||
          pixels[i+2] !== (covered ? 0 : 170) || pixels[i+3] !== 255) wrong++;
    }
    return [canvas.width, canvas.height, wrong];
  }, [...saved]);
  expect(result).toEqual([400, 200, 0]);
});
async function sample(page: Page, file: Buffer, points: number[][]) {
  return page.evaluate(async ({ bytes, points }) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const g = canvas.getContext("2d")!;
    g.drawImage(bitmap, 0, 0);
    bitmap.close();
    return points.map(([x, y]) => Array.from(g.getImageData(x, y, 1, 1).data));
  }, { bytes: [...file], points });
}

test("малый PNG при задержке кодера сохраняет заливку и прозрачность", async ({ page }) => {
  await page.goto("/#/hide");
  await page.locator("#file").setInputFiles(await picture(page, 300, 200, "rgba(255,0,0,.5)"));
  const area = page.getByRole("application");
  for (const key of ["Home", "Enter", "ArrowRight", "ArrowDown", "Enter"]) await area.press(key);
  await page.evaluate(() => {
    // Hold only the asynchronous result. The backup must encode the actual marked canvas.
    HTMLCanvasElement.prototype.toBlob = () => {};
  });
  await page.locator("#apply").press("Enter");
  const save = page.locator("#save");
  await expect(save).toBeVisible();
  const png = await download(page, save);
  checkPng(png);
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([300, 200]);
  expect(await sample(page, png, [[0, 0], [1, 0]])).toEqual([[0, 0, 0, 255], [255, 0, 0, 128]]);
});

test("с клавиатуры — две области, отмена, возврат, удаление и недавние", async ({ page }) => {
  await page.goto("/#/hide");
  await expect(page.locator("h1")).toHaveText("Скрыть данные");
  const file = await picture(page, 300, 200, "rgba(255,0,0,.5)");
  await page.locator("#file").setInputFiles(file);
  const surface = page.getByRole("application", { name: /Области/ });
  await expect(page.locator("#apply")).toBeDisabled();
  for (const key of ["Home", "Enter", "ArrowRight", "ArrowDown", "Enter"]) await surface.press(key);
  await page.locator("#apply").press("Enter");
  const save = page.locator("#save");
  const first = await download(page, save);
  const black = [0,0,0,255], red = [255,0,0,128];
  const points = [[0,0], [1,0], [200,150], [299,199]];
  expect(await sample(page, first, points)).toEqual([black, red, red, red]);
  await drag(page, 1 - .01, .99, .5, .5);
  await expect(page.locator("#save[href]")).toHaveCount(0);
  await page.locator("#apply").click();
  expect(await sample(page, await download(page, save), points)).toEqual([black, red, black, red]);
  await surface.press("Enter");
  await expect(save).toBeHidden();
  await surface.press("Escape");
  await expect(save).toBeVisible();
  await page.getByRole("button", { name: "Отменить последнее" }).click();
  await page.locator("#apply").click();
  expect(await sample(page, await download(page, save), points)).toEqual([black, red, red, red]);
  const old = await save.getAttribute("href");
  const canvas = await page.locator("canvas").elementHandle();
  await page.locator("header a").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Что хотите сделать?");
  expect(await canvas!.evaluate(c => (c as HTMLCanvasElement).width)).toBe(0);
  expect(await page.evaluate(u => fetch(u!).then(() => true, () => false), old)).toBe(false);
  await page.goBack();
  expect((await download(page, save)).equals(first)).toBe(true);
  await page.getByRole("button", { name: "Убрать фото" }).click();
  await expect(page.locator("#choose")).toBeFocused();
  await expect(page.locator("canvas,#save[href]")).toHaveCount(0);
  await page.locator("header a").first().click();
  await page.reload();
  await page.locator("#recent").click();
  await page.getByRole("link", { name: "Скрыть данные", exact: true }).click();
  await expect(page.locator("#choose")).toBeVisible();
});

test("ориентированный JPEG с исходной миниатюрой EXIF не попадает в PNG", async ({ page }) => {
  await page.goto("/#/hide");
  await expect(page.locator("h1")).toHaveText("Скрыть данные");
  const file = await picture(page, 120, 80, "blue", "А042.jpg", "image/jpeg");
  const thumb = (await picture(page, 40, 30, "blue", "thumb.jpg", "image/jpeg")).buffer;
  // TIFF little-endian. IFD0 orientation 6, IFD1 JPEG offset 56 and length.
  const exif = Buffer.from("ffe1000045786966000049492a000800000001001201030001000000060000001a000000020001020400010000003800000002020400010000000000000000000000", "hex");
  exif.writeUInt16BE(exif.length - 2 + thumb.length, 2);
  exif.writeUInt32LE(thumb.length, exif.length - 8);
  file.buffer = Buffer.concat([file.buffer.subarray(0, 2), exif, thumb, file.buffer.subarray(2)]);
  await page.locator("#file").setInputFiles(file);
  await drag(page, .2, .2, .8, .8);
  await page.locator("#apply").click();
  const link = page.locator("#save");
  await expect(link).toHaveAttribute("download", "smekio.png");
  const png = await download(page, link);
  checkPng(png);
  expect(png.includes(thumb)).toBe(false);
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([80,120]);
  expect(await sample(page, png, [[40,60]])).toEqual([[0,0,0,255]]);
});

test("передача из сжатия, повтор версии и отказ от замены из серии", async ({ page }) => {
  await page.goto("/#/compress");
  const a = await picture(page, 300, 200, "red", "one.png");
  await page.locator("#file").setInputFiles(a);
  await page.locator("#apply").click();
  const original = await download(page, page.locator("#save"));
  const button = page.getByRole("button", { name: "Скрыть данные", exact: true });
  await expect(button).toBeVisible();
  await button.click();
  await drag(page, .1, .1, .6, .6);
  await page.locator("#apply").click();
  const result = await download(page, page.locator("#save"));
  await page.getByRole("link", { name: "Вернуться к сжатию" }).click();
  await expect(button).toBeFocused();
  expect((await download(page, page.locator("#save"))).equals(original)).toBe(true);
  await button.click();
  expect((await download(page, page.locator("#save"))).equals(result)).toBe(true);
  await page.goBack();
  await page.locator("#clear").click();
  await page.locator("#file").setInputFiles([a, await picture(page, 150, 100, "blue", "two.png")]);
  await page.locator("#batchApply").click();
  const row = page.getByRole("button", { name: "Скрыть данные two.png" });
  page.once("dialog", d => d.dismiss());
  await row.click();
  await expect(page.locator("#notice")).toContainText("отменена");
  await page.goForward();
  expect((await download(page, page.locator("#save"))).equals(result)).toBe(true);
  await page.goBack();
  page.once("dialog", d => d.accept());
  await row.click();
  await expect(page.locator("#name")).toContainText("two");
  await expect(page.locator("#apply")).toBeDisabled();
  await expect(page.locator("#save[href]")).toHaveCount(0);
});
test.describe("сенсорный экран", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });
  test("два касания и отмена первого угла", async ({ page }) => {
    await page.goto("/#/hide");
    await page.locator("#file").setInputFiles(await picture(page, 400, 200));
    const canvas = page.locator("canvas");
    await expect(canvas).toBeVisible();
    const box = (await canvas.boundingBox())!;
    await canvas.tap({ position: { x: 8, y: 8 } });
    await page.getByRole("button", { name: "Отменить выбор" }).tap();
    await expect(page.locator("#apply")).toBeDisabled();
    await expect(page.locator("#undo")).toBeDisabled();
    await canvas.tap({ position: { x: box.width * .75, y: box.height * .75 } });
    await canvas.tap({ position: { x: box.width * .25, y: box.height * .25 } });
    await expect(page.locator("#apply")).toBeEnabled();
    await page.locator("#apply").tap();
    await expect(page.locator("#save")).toBeVisible();
    const png = await download(page, page.locator("#save"));
    expect(await sample(page, png, [[200,100], [20,10]])).toEqual([[0,0,0,255],[255,0,0,255]]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});

test("ошибка замены и отмена запоздалой записи, включая очистку сеанса", async ({ page }) => {
  await page.goto("/#/hide");
  await page.locator("#file").setInputFiles(await picture(page));
  await drag(page, .2, .2, .8, .8);
  await page.locator("#apply").click();
  const copy = await download(page, page.locator("#save"));
  page.once("dialog", d => d.accept());
  await page.locator("#file").setInputFiles({ name: "bad.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(13) });
  await expect(page.getByRole("alert")).toBeVisible();
  expect((await download(page, page.locator("#save"))).equals(copy)).toBe(true);
  await drag(page, .1, .1, .5, .5);
  for (const clear of [false, true]) {
    await page.evaluate(() => {
      const encode = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
        HTMLCanvasElement.prototype.toBlob = encode;
        encode.call(this, blob => Reflect.set(window, "finish", () => callback(blob)), ...args);
      };
    });
    await page.locator("#apply").click();
    await page.waitForFunction(() => Reflect.has(window, "finish"));
    if (clear) {
      page.once("dialog", d => d.accept());
      await page.locator("#clear-session").click();
      await expect(page.locator("#choose")).toBeVisible();
      await expect(page.locator("canvas")).toHaveCount(0);
    } else {
      await page.locator("#cancel").click();
      await expect(page.locator("#apply")).toBeEnabled();
    }
    await page.evaluate(() => {
      Reflect.get(window, "finish")();
      Reflect.deleteProperty(window, "finish");
    });
    await expect(page.locator("#save[href]")).toHaveCount(0);
  }
});
test("восстановить фото после отмены чтения при возврате", async ({ page }) => {
  await page.goto("/#/hide");
  await page.locator("#file").setInputFiles(await picture(page));
  await drag(page, .25, .25, .75, .75);
  await page.locator("header a").first().click();
  await page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = async function () {
      Blob.prototype.arrayBuffer = read;
      await new Promise<void>(resolve => Reflect.set(window, "resume", resolve));
      return read.call(this);
    };
  });
  await page.goBack();
  await page.waitForFunction(() => Reflect.has(window, "resume"));
  await page.locator("#cancel").click();
  await page.evaluate(() => Reflect.get(window, "resume")());
  const retry = page.getByRole("button", { name: "Показать фото" });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.locator("canvas")).toBeVisible();
  await page.locator("#apply").click();
  const png = await download(page, page.locator("#save"));
  expect(await sample(page, png, [[150,100], [0,0]])).toEqual([[0,0,0,255],[255,0,0,255]]);
});

test("файл маяка с диска — проверка каждого пикселя по границам с клавиатуры", async ({ page }) => {
  await page.goto("/#/hide");
  await page.locator("#file").setInputFiles("src/assets/lighthouse.png");
  const area = page.getByRole("application");
  await expect(page.locator("#source")).toHaveText("1536 × 1024 px");
  await area.press("Enter");
  await area.press("End");
  await area.press("Enter");
  await page.locator("#apply").click();
  const png = await download(page, page.locator("#save"));
  checkPng(png);
  const dimensions = await page.evaluate(async (data) => {
    const decoded = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
    const c = document.createElement("canvas");
    c.width = decoded.width;
    c.height = decoded.height;
    const g = c.getContext("2d")!;
    g.drawImage(decoded, 0, 0);
    decoded.close();
    const pixels = g.getImageData(0, 0, c.width, c.height).data;
    Reflect.set(window, "savedPixels", pixels);
    return [c.width, c.height];
  }, png.toString("base64"));
  expect(dimensions).toEqual([1536, 1024]);
  await page.locator("#undo").click();
  await expect(page.locator("#undo")).toBeDisabled();
  await expect(page.locator("#cancel")).toBeHidden();
  expect(await page.locator("canvas").evaluate(c => {
    const pixels = Reflect.get(window, "savedPixels") as Uint8Array;
    const original = (c as HTMLCanvasElement).getContext("2d")!.getImageData(0,0,1536,1024).data;
    let changed = 0;
    for (let y = 0; y < 1024; y++) for (let x = 0; x < 1536; x++) {
      const covered = x >= 768 && y >= 512;
      const i = 4 * (y * 1536 + x);
      if (covered && pixels[i] !== original[i]) changed++;
      for (let channel = 0; channel < 4; channel++) {
        const expected = covered ? (channel === 3 ? 255 : 0) : original[i+channel];
        if (pixels[i+channel] !== expected) return -1;
      }
    }
    return changed;
  })).toBeGreaterThan(0);
});

test("при возврате к фото с клавиатуры видны и размер готовой копии, и координаты", async ({ page }) => {
  await page.goto("/#/hide");
  await page.locator("#file").setInputFiles(await picture(page, 400, 200));
  const area = page.locator("#surface");
  await expect(page.locator("canvas")).toBeVisible();
  for (const key of ["Home", "Enter", "Shift+ArrowRight", "Shift+ArrowDown", "Enter"])
    await area.press(key);
  await page.locator("#apply").press("Enter");
  const save = page.locator("#save");
  await expect(save).toBeVisible();
  const bytes = await save.evaluate(async (a: HTMLAnchorElement) => (await (await fetch(a.href)).blob()).size);
  await area.press("Home");
  await expect(area).toBeFocused();
  await expect(page.locator("#hint")).toContainText("Указатель");
  await expect(save).toBeVisible();
  const status = await page.getByRole("status").filter({ hasText: "Копия готова" }).innerText();
  expect(status.replace(/\s/g, "")).toContain(String(bytes));
  await area.press("Enter");
  await expect(save).toBeHidden();
  await area.press("Escape");
  await expect(save).toBeVisible();
  expect((await page.getByRole("status").filter({ hasText: "Копия готова" }).innerText()).replace(/\s/g, "")).toContain(String(bytes));
});
