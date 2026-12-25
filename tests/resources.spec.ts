import { test, expect } from "./browser";
import { download, picture } from "./files";

test("серия без предпросмотра не создаёт URL оригиналов и освобождает декодер до записи", async ({
  page,
}) => {
  await page.goto("/#/compress");
  const file = await picture(page, 600, 400, "blue", "a.jpg", "image/jpeg");
  await page.locator('[data-mode="manual"]').click();
  await page.locator("#file").setInputFiles([file, { ...file, name: "b.jpg" }]);
  await page.evaluate(() => {
    const create = URL.createObjectURL.bind(URL);
    const decode = window.createImageBitmap.bind(window);
    const encode = HTMLCanvasElement.prototype.toBlob;
    let originals = 0;
    const images: ImageBitmap[] = [];
    const canvases: HTMLCanvasElement[] = [];
    const openDuringEncoding: number[] = [];
    URL.createObjectURL = (blob) => {
      if (blob instanceof File) originals++;
      return create(blob);
    };
    window.createImageBitmap = (async (...args: Parameters<typeof createImageBitmap>) => {
      const bitmap = await decode(...args);
      images.push(bitmap);
      return bitmap;
    }) as typeof createImageBitmap;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      canvases.push(this);
      openDuringEncoding.push(images.filter((b) => b.width).length);
      encode.call(this, callback, ...args);
    };
    Reflect.set(window, "batchResources", () => ({
      originals,
      openDuringEncoding,
      sizes: canvases.map((c) => c.width * c.height),
    }));
  });
  await page.locator("#batchApply").click();
  await expect(page.locator("#batchZip[href]")).toBeVisible();
  await expect(page.locator("#batchList li[data-state=ready]")).toHaveCount(2);
  expect(await page.evaluate(() => Reflect.get(window, "batchResources")())).toEqual({
    originals: 0,
    openDuringEncoding: [0, 0],
    sizes: [0, 0],
  });
  const bytes = await download(page, page.locator("#batchList a").first());
  expect(bytes.readUInt16BE()).toBe(0xffd8);
  expect(await page.evaluate(async (data) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(data)], { type: "image/jpeg" }));
    try {
      return [image.width, image.height];
    } finally {
      image.close();
    }
  }, [...bytes])).toEqual([600, 400]);
});

test("очистка во время чтения заголовка не запускает отрисовку старого кадра", async ({ page }) => {
  await page.goto("/#/compress");
  const old = await picture(page, 710, 480);
  const next = await picture(page, 210, 140);
  await page.locator("#file").setInputFiles([old, old]);
  await page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = async function () {
      Blob.prototype.arrayBuffer = read;
      const data = await read.call(this);
      await new Promise<void>((resume) => Reflect.set(window, "resumeHeader", resume));
      return data;
    };
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    const widths: number[] = [];
    Reflect.set(window, "drawnWidths", widths);
    CanvasRenderingContext2D.prototype.drawImage = new Proxy(draw, {
      apply(target, ctx, args) {
        widths.push(ctx.canvas.width);
        return Reflect.apply(target, ctx, args);
      },
    });
  });
  await page.locator("#batchApply").click();
  await page.waitForFunction(() => Reflect.has(window, "resumeHeader"));
  page.once("dialog", (d) => d.accept());
  await page.locator("#clear-session").click();
  await expect(page.locator("#choose")).toBeVisible();
  await page.locator("#file").setInputFiles([next, next]);
  await page.locator("#batchApply").click();
  await page.evaluate(() => Reflect.get(window, "resumeHeader")());
  await expect(page.locator("#batchZip[href]")).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, "drawnWidths"))).not.toContain(710);
  expect((await download(page, page.locator("#batchList a").first())).equals(next.buffer)).toBe(true);
});

test("отмена серии закрывает запоздалый bitmap и не публикует копию", async ({ page }) => {
  await page.goto("/#/compress");
  const file = await picture(page);
  await page.locator("#file").setInputFiles([file, file]);
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = (async (...args: Parameters<typeof createImageBitmap>) => {
      window.createImageBitmap = decode;
      const bitmap = await decode(...args);
      Reflect.set(window, "lateBitmap", bitmap);
      await new Promise<void>((resume) => Reflect.set(window, "resumeBitmap", resume));
      return bitmap;
    }) as typeof createImageBitmap;
  });
  await page.locator("#batchApply").click();
  await page.waitForFunction(() => Reflect.has(window, "resumeBitmap"));
  await page.locator("#batchCancel").click();
  await page.evaluate(() => Reflect.get(window, "resumeBitmap")());
  await page.waitForFunction(() => Reflect.get(window, "lateBitmap").width === 0);
  await expect(page.locator("#batchList li[data-state=cancelled]")).toHaveCount(2);
  await expect(page.locator("#batchList a[href], #batchZip[href]")).toHaveCount(0);
  await page.locator("#batchRetry").click();
  await expect(page.locator("#batchZip[href]")).toBeVisible();
  await expect(page.locator("#batchList li[data-state=ready]")).toHaveCount(2);
});

test("расчёт не возвращается после закрытия, переход на пустой инструмент снимает старое состояние", async ({
  page,
}) => {
  await page.goto("/#/measure");
  await page.locator("#file").setInputFiles(await picture(page));
  await page.locator("#save").click();
  await page.locator("#check-furniture").click();
  await page.locator("#room-1").fill("99");
  await page.evaluate(() => (location.hash = "/tools"));
  const headings = page.getByRole("heading", { level: 1 });
  await expect(page.getByRole("heading", { level: 1, name: "Что хотите сделать?", exact: true })).toBeVisible();
  await expect(headings).toHaveCount(1);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Размеры на фото", exact: true })).toBeVisible();
  await expect(headings).toHaveCount(1);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await page.locator("#save").click();
  await page.locator("#check-furniture").click();
  await expect(page.locator("#room-1")).toHaveValue("");
});
for (const stage of ["чтения заголовка", "декодирования"]) {
  test("отмена PDF во время " + stage + " не запускает следующий шаг обработки фото", async ({ page }) => {
    await page.goto("/#/photo-pdf");
    const file = await picture(page, 710, 480);
    await page.evaluate((header) => {
      const pause = () => new Promise<void>(resolve => Reflect.set(window, "resumePhoto", resolve));
      const read = Blob.prototype.arrayBuffer;
      const decode = window.createImageBitmap.bind(window);
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      const images: ImageBitmap[] = [];
      let drawn = 0;
      if (header) Blob.prototype.arrayBuffer = async function () {
        Blob.prototype.arrayBuffer = read;
        const data = await read.call(this);
        await pause();
        return data;
      };
      window.createImageBitmap = (async (...args: Parameters<typeof createImageBitmap>) => {
        const bitmap = await decode(...args);
        images.push(bitmap);
        if (!header && images.length === 1) await pause();
        return bitmap;
      }) as typeof createImageBitmap;
      CanvasRenderingContext2D.prototype.drawImage = new Proxy(draw, {
        apply(target, ctx, args) {
          if (args[0] === images[0]) drawn++;
          return Reflect.apply(target, ctx, args);
        },
      });
      Reflect.set(window, "photoWork", () => ({ widths: images.map(b => b.width), drawn }));
    }, stage === "чтения заголовка");
    await page.locator("#file").setInputFiles(file);
    await page.waitForFunction(() => Reflect.has(window, "resumePhoto"));
    await page.locator("#cancel").click();
    await page.evaluate(() => Reflect.get(window, "resumePhoto")());
    await expect(page.locator("#resume")).toBeVisible();
    expect(await page.evaluate(() => Reflect.get(window, "photoWork")())).toEqual({
      widths: stage === "чтения заголовка" ? [] : [0], drawn: 0,
    });
    await page.locator("#resume").click();
    await page.locator("#build").click();
    expect((await download(page, page.locator("#save"))).toString("latin1")).toContain("/Count 1");
  });
}

test("при повторном входе в PDF создаются только видимые миниатюры", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/photo-pdf");
  const a = await picture(page);
  await page.locator("#file").setInputFiles(Array.from({ length: 20 }, () => a));
  await expect(page.locator("#build")).toBeEnabled();
  await page.locator("header a").first().click();
  await page.goBack();
  await expect(page.locator("#pages li")).toHaveCount(20);
  const visible = page.locator("#pages canvas").first();
  await expect.poll(() => visible.evaluate((c: HTMLCanvasElement) => c.width)).toBe(180);
  const last = page.locator("#pages canvas").last();
  expect(await last.evaluate((c: HTMLCanvasElement) => c.width)).toBe(0);
  await last.scrollIntoViewIfNeeded();
  await expect.poll(() => last.evaluate((c: HTMLCanvasElement) => c.width)).toBe(180);
});
