import { test, expect } from "./browser";
import { download } from "./files";

test("готовые прозрачные фото центрируются, ошибки изолированы, ZIP содержит уникальные имена", async ({ page }) => {
  await page.goto("/#/products");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Фото товаров");
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 120; c.height = 80;
    const ctx = c.getContext("2d")!; ctx.fillStyle = "red"; ctx.fillRect(70, 10, 40, 20);
    return c.toDataURL().split(",")[1];
  });
  const file = { name: "товар.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") };
  await page.locator("#file").setInputFiles([file, { ...file, buffer: Buffer.from("bad") }, file]);
  await page.getByLabel("Готовый прозрачный PNG").check();
  await page.getByLabel("Холст").selectOption("custom");
  await page.getByLabel("Ширина, px").fill("300");
  await page.getByLabel("Высота, px").fill("400");
  await page.getByLabel("Поля, %").fill("10");
  await page.getByRole("button", { name: "Подготовить карточки" }).click();
  const saves = page.getByRole("button", { name: "Скачать PNG", exact: true });
  await expect(saves).toHaveCount(2);
  await expect(page.getByRole("alert")).toContainText("Файл");
  const bytes = await download(page, saves.first());
  const result = await page.evaluate(async data => {
    const image = new Image(); image.src = "data:image/png;base64," + data; await image.decode();
    const c = document.createElement("canvas"); c.width = image.width; c.height = image.height;
    const g = c.getContext("2d")!; g.drawImage(image, 0, 0);
    const p = (x: number, y: number) => [...g.getImageData(x,y,1,1).data];
    return { size: [c.width,c.height], outside: p(29,200), center: p(150,200), top: p(150,139) };
  }, bytes.toString("base64"));
  expect(result).toEqual({ size: [300,400], outside: [255,255,255,255], center: [255,0,0,255], top: [255,255,255,255] });
  const zip = await download(page, page.getByRole("button", {name: "Скачать ZIP"}));
  expect(zip.readUInt32LE(0)).toBe(0x04034b50);
  const names: string[] = [];
  for (let offset = 0; zip.readUInt32LE(offset) === 0x04034b50;) {
    const length = zip.readUInt16LE(offset + 26), start = offset + 30 + length + zip.readUInt16LE(offset + 28);
    names.push(zip.subarray(offset + 30, offset + 30 + length).toString("utf8"));
    const end = start + zip.readUInt32LE(offset + 18);
    expect(zip.subarray(start, end).equals(bytes)).toBe(true);
    offset = end;
  }
  expect(names).toEqual(["товар-товар.png", "товар-товар (3).png"]);
  await page.getByLabel("Поля, %").fill("20");
  await expect(saves).toHaveCount(0);
  for (const width of [320,390,1440]) {
    await page.setViewportSize({width,height:800});
    await page.emulateMedia({colorScheme: width === 390 ? "dark" : "light"});
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("ИИ запускается только по команде, отменяется, повторяется и сохраняет маску", async ({ page, context }) => {
  test.setTimeout(120000);
  let requests = 0, rejectFirst = true;
  await context.route("**/*.onnx", route => { requests++; return rejectFirst ? route.abort() : route.continue(); });
  await page.goto("/#/products");
  const data = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 640; c.height = 480;
    const g = c.getContext("2d")!; g.fillStyle = "#b3e4ed"; g.fillRect(0,0,640,480);
    const fill = g.createRadialGradient(265,172,12,307,218,180);
    fill.addColorStop(0,"#ffe487"); fill.addColorStop(0.45,"#ff8c17"); fill.addColorStop(1,"#b73108");
    g.fillStyle = fill; g.beginPath(); g.arc(320,236,148,0,Math.PI*2); g.fill();
    return c.toDataURL("image/jpeg").split(",")[1];
  });
    const file = {name:"object.jpg",mimeType:"image/jpeg",buffer:Buffer.from(data,"base64")};
  await page.locator("#file").setInputFiles([file, { ...file, name: "other.jpg" }]);
  expect(requests).toBe(0);
  const apply = page.getByRole("button", {name:"Подготовить карточки"});
  await apply.press("Enter");
  await expect(page.getByRole("alert")).toBeVisible({timeout:30000});
  rejectFirst = false;
  const afterFailure = requests;
  await apply.click();
  await expect.poll(() => requests).toBeGreaterThan(afterFailure);
  await page.getByRole("button", {name:"Отмена", exact:true}).click();
  await expect(page.getByRole("status")).toContainText("отменена");
  const beforeRetry = requests;
  await apply.click();
  const saves = page.getByRole("button",{name:"Скачать PNG",exact:true});
  const save = saves.first();
  await expect(saves).toHaveCount(2, {timeout:90000});
  await expect(save).toBeEnabled({timeout:90000});
  const pixels = await page.evaluate(async () => {
    const img = document.querySelector<HTMLImageElement>(".product-item img")!; await img.decode();
    const c = document.createElement("canvas"); c.width=img.naturalWidth; c.height=img.naturalHeight;
    const ctx = c.getContext("2d")!; ctx.drawImage(img,0,0);
    return {size:[c.width,c.height],corner:[...ctx.getImageData(0,0,1,1).data],center:[...ctx.getImageData(450,600,1,1).data]};
  });
  expect(pixels.size).toEqual([900,1200]); expect(pixels.corner).toEqual([255,255,255,255]);
  expect(pixels.center[0]).toBeGreaterThan(160); expect(pixels.center[2]).toBeLessThan(150);
  const count = requests;
  expect(count - beforeRetry).toBe(1);
  await page.getByLabel("Холст").selectOption("square");
  await expect(saves).toHaveCount(0);
  await apply.press("Enter");
  await expect(save).toBeEnabled({timeout:30000});
  expect(requests).toBe(count);
  await expect(page.locator(".product-item img").first()).toHaveJSProperty("naturalWidth",1200);
  await expect(page.locator(".product-item img").first()).toHaveJSProperty("naturalHeight",1200);
});




test.describe("навигация на телефоне", () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 800 } });
  test("фото товаров и удаление фона сохраняются после возврата в мастерскую", async ({ page }) => {
    await page.goto("/#/products");
    const data = await page.evaluate(() => {
      const c = document.createElement("canvas"); c.width = 100; c.height = 80;
      const g = c.getContext("2d")!; g.fillStyle = "red"; g.fillRect(20, 10, 30, 30);
      return c.toDataURL().split(",")[1];
    });
    const file = { name: "товар.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
    await page.locator("#file").setInputFiles([file, { ...file, name: "другой.png" }]);
    await page.getByLabel("Готовый прозрачный PNG").check();
    await page.getByRole("button", { name: "Подготовить карточки" }).tap();
    await expect(page.getByRole("button", { name: "Скачать ZIP" })).toBeEnabled();
    const back = page.getByRole("link", { name: "Все инструменты", exact: true });
    await expect(back).toBeVisible();
    await back.tap();
    await page.getByRole("region", { name: "Фото", exact: true }).getByRole("button", { name: "Ещё действия · 5" }).tap();
    await page.getByRole("link", { name: "Фото товаров", exact: true }).tap();
    await expect(page.getByRole("button", { name: "Скачать PNG", exact: true })).toHaveCount(2);
    await expect(page.getByLabel("Готовый прозрачный PNG")).toBeChecked();
    await back.tap();
    await page.getByRole("link", { name: "Убрать фон", exact: true }).tap();
    await page.locator("#file").setInputFiles(file);
    await expect(page.locator("#filename")).toHaveText(file.name);
    await expect(back).toBeVisible();
    await back.tap();
    await page.getByRole("link", { name: "Убрать фон", exact: true }).tap();
    await expect(page.locator("#filename")).toHaveText(file.name);
    await back.tap();
    await page.getByRole("link", { name: "Размеры на фото", exact: true }).tap();
    await page.locator("#file").setInputFiles(file);
    await expect(page.locator("#resolution")).toHaveText("100 × 80 px");
    await expect(back).toBeVisible();
    await page.locator("#keyboard-add").tap();
    await expect(page.locator("form#editor")).toBeVisible();
    await expect(back).toBeHidden();
  });
});
