import { test, expect, type Page } from "./browser";
import { download, picture } from "./files";
const openManual = (page: Page) => page.getByText("Настроить вручную", { exact: true }).click();

for (const width of [390, 1440]) {
  test(`фото по требованиям: проверенная копия на ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
    await page.goto("/");
    await page.getByRole("searchbox").fill("JPG 800×600 до 300 КБ");
    await page.getByRole("link", { name: "Фото по требованиям", exact: true }).press("Enter");
    await openManual(page);
    await expect(page.getByLabel("Ширина, px")).toHaveValue("800");
    await expect(page.getByLabel("Высота, px")).toHaveValue("600");
    await expect(page.getByLabel("Лимит, КБ")).toHaveValue("300");
    await page.locator("#file").setInputFiles(await picture(page, 1200, 1600));
    await page.getByLabel("С белыми полями").check();
    await page.getByRole("button", { name: "Подготовить копию" }).click();
    await expect(page.getByText("Все условия выполнены")).toBeVisible();
    const bytes = await download(page, page.getByRole("link", { name: "Скачать проверенное фото" }));
    expect(bytes.length).toBeLessThanOrEqual(300000);
    expect(bytes.readUInt16BE()).toBe(0xffd8);
    const result = await page.evaluate(async data => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
      const canvas = document.createElement("canvas");
      canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      return { w: image.width, h: image.height, edge: [...ctx.getImageData(0, 300, 1, 1).data] };
    }, bytes.toString("base64"));
    expect(result).toEqual({ w: 800, h: 600, edge: [255, 255, 255, 255] });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("подходящий оригинал, конфликт лимита, отмена и повторное открытие", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("region", { name: "Фото", exact: true }).getByRole("button", { name: "Ещё действия · 5" }).click();
  await page.getByRole("link", { name: "Фото по требованиям", exact: true }).click();
  const original = await picture(page, 800, 600, "red", "original.jpg", "image/jpeg");
  original.buffer = Buffer.concat([original.buffer, Buffer.alloc(300000 - original.buffer.length)]);
  await page.locator("#file").setInputFiles(original);
  await expect(page.getByText("Размер файла: 300000 байт", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Подготовить копию" }).click();
  const save = page.getByRole("link", { name: "Скачать проверенное фото" });
  expect(await download(page, save)).toEqual(original.buffer);
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await page.getByRole("searchbox").fill("JPG 600×800 до 200 КБ");
  await page.locator("#own").click();
  await expect(page.getByLabel("Ширина, px")).toHaveValue("800");
  await expect(page.locator("#notice")).toContainText("600×800");
  expect(await download(page, save)).toEqual(original.buffer);
  await openManual(page);
  await page.getByLabel("Лимит, КБ").fill("1");
  await page.getByRole("button", { name: "Подготовить копию" }).click();
  await expect(page.getByText("Копия не соответствует всем условиям")).toBeVisible();
  await expect(page.getByText(/Не выполнено — Размер файла/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Лимит превышен" })).toBeVisible();
  await expect(save).toBeHidden();
  await page.getByLabel("Лимит, КБ").fill("300");
  await page.locator("#file").setInputFiles(await picture(page, 1200, 1600));
  await expect(page.getByText(/Ширина: 1200 px/)).toBeVisible();
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      HTMLCanvasElement.prototype.toBlob = encode;
      setTimeout(() => encode.apply(this, args), 1200);
    };
  });
  await page.getByRole("button", { name: "Подготовить копию" }).click();
  await page.getByRole("button", { name: "Отмена" }).click();
  await expect(page.getByText("Обработка отменена. Можно повторить.")).toBeVisible();
  await expect(save).toBeHidden();
  await page.getByRole("button", { name: "Подготовить копию" }).click();
  await expect(save).toBeVisible();
  const cropped = await download(page, save);
  expect(cropped.length).toBeLessThanOrEqual(300000);
  const pixel = await page.evaluate(async data => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
    const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext("2d")!; ctx.drawImage(image, 0, 0);
    return [...ctx.getImageData(0, 300, 1, 1).data];
  }, cropped.toString("base64"));
  expect(pixel[0]).toBeGreaterThan(240);
  expect(pixel[1]).toBeLessThan(15);
  await page.reload();
  await expect(page.getByText("Выберите фото", { exact: true })).toBeVisible();
  await expect(save).toBeHidden();
});

async function stripePhoto(page: import("@playwright/test").Page) {
  // These framing scenarios explicitly request the existing sample conditions.
  await page.getByText("Шаблоны требований", { exact: true }).click();
  await page.getByLabel("Выбрать шаблон").selectOption("example");
  await page.getByRole("button", { name: "Применить шаблон" }).click();
  await page.getByText("Шаблоны требований", { exact: true }).click();
  await openManual(page);
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 1200; canvas.height = 1600;
    const ctx = canvas.getContext("2d")!;
    for (const [y, color] of [[0, "red"], [400, "lime"], [1200, "blue"]] as const) {
      ctx.fillStyle = color; ctx.fillRect(0, y, 1200, 400);
    }
    ctx.fillStyle = "lime"; ctx.fillRect(0, 800, 1200, 400);
    ctx.fillStyle = "white"; ctx.fillRect(590, 790, 20, 20);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return { name: "полосы.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

async function samples(page: import("@playwright/test").Page, bytes: Buffer, points: [number, number][]) {
  return page.evaluate(async ({ data, points }) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
    const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext("2d")!; ctx.drawImage(image, 0, 0); image.close();
    return { w: canvas.width, h: canvas.height, pixels: points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]) };
  }, { data: bytes.toString("base64"), points });
}

for (const width of [390, 1440]) {
  test(`ручная обрезка сохраняет выбранную область на ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/#/requirements");
    await page.locator("#file").setInputFiles(await stripePhoto(page));
    await page.getByLabel("Ручное кадрирование").check();
    const area = page.getByRole("button", { name: "Область кадрирования" });
    await expect(area).toBeVisible();
    await area.press("Home");
    const draft = page.getByRole("img", { name: "Предпросмотр кадра" });
    await expect(draft).toBeVisible();
    const previewTop = await draft.evaluate(el => {
      const canvas = el as HTMLCanvasElement;
      return [...canvas.getContext("2d")!.getImageData(canvas.width / 2, canvas.height / 10, 1, 1).data];
    });
    expect(previewTop[0]).toBeGreaterThan(220);
    const save = page.getByRole("link", { name: "Скачать проверенное фото" });
    await page.getByRole("button", { name: "Подготовить копию" }).click();
    const top = await samples(page, await download(page, save), [[400, 70], [400, 530]]);
    expect([top.w, top.h]).toEqual([800, 600]);
    expect(top.pixels[0][0]).toBeGreaterThan(220);
    expect(top.pixels[1][1]).toBeGreaterThan(220);
    await area.press("End");
    await expect(save).toBeHidden();
    const previewBottom = await draft.evaluate(el => {
      const canvas = el as HTMLCanvasElement;
      return [...canvas.getContext("2d")!.getImageData(canvas.width / 2, canvas.height * .9, 1, 1).data];
    });
    expect(previewBottom[2]).toBeGreaterThan(220);
    await page.getByRole("button", { name: "Подготовить копию" }).click();
    const bottom = await samples(page, await download(page, save), [[400, 70], [400, 530]]);
    expect(bottom.pixels[0][1]).toBeGreaterThan(220);
    expect(bottom.pixels[1][2]).toBeGreaterThan(220);
  });
}

test("размытые поля сохраняют резкое фото целиком", async ({ page }) => {
  await page.goto("/#/requirements");
  await page.locator("#file").setInputFiles(await stripePhoto(page));
  await page.getByLabel("С размытыми полями").check();
  await expect(page.getByRole("img", { name: "Предпросмотр кадра" })).toBeVisible();
  await page.getByRole("button", { name: "Подготовить копию" }).click();
  const result = await samples(page, await download(page, page.locator("#save")), [[400, 40], [400, 300], [400, 560], [10, 300], [10, 33], [400, 146], [400, 154]]);
  expect([result.w, result.h]).toEqual([800, 600]);
  expect(result.pixels[0][0]).toBeGreaterThan(220);
  expect(result.pixels[1].slice(0, 3).every(v => v > 200)).toBe(true);
  expect(result.pixels[2][2]).toBeGreaterThan(220);
  expect(result.pixels[3][1]).toBeGreaterThan(180);
  expect(result.pixels[3][0]).toBeLessThan(80);
  expect(result.pixels[4][0]).toBeGreaterThan(30);
  expect(result.pixels[4][1]).toBeGreaterThan(30);
  expect(result.pixels[5][0]).toBeGreaterThan(220);
  expect(result.pixels[6][1]).toBeGreaterThan(220);
});

test("текст и шаблон применяют требования, сохраняются во вкладке и очищаются при перезагрузке", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/#/requirements");
  const text = page.getByLabel("Условия одной строкой");
  await text.fill("Формат: PNG. Ширина 640 px; высота 480 px; лимит 0,25 МБ");
  await page.getByRole("button", { name: "Применить", exact: true }).click();
  await openManual(page);
  await expect(page.getByRole("combobox", { name: "Формат", exact: true })).toHaveValue("png");
  await expect(page.getByLabel("Ширина, px")).toHaveValue("640");
  await expect(page.getByLabel("Высота, px")).toHaveValue("480");
  await expect(page.getByLabel("Лимит, КБ")).toHaveValue("250");
  await page.getByText("Шаблоны требований", { exact: true }).click();
  await page.getByLabel("Название шаблона").fill("Моя анкета");
  await page.getByRole("combobox", { name: "Категория", exact: true }).selectOption("forms");
  await page.getByRole("button", { name: "Сохранить шаблон" }).click();
  await page.getByLabel("Ширина, px").fill("700");
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await page.getByRole("searchbox").fill("Формат: JPEG. 800 × 600 пикселей. До 300 КБ");
  await page.getByRole("link", { name: "Фото по требованиям", exact: true }).click();
  await expect(page.getByLabel("Ширина, px")).toHaveValue("700");
  await expect(text).toHaveValue(/^Формат: PNG/);
  await page.getByRole("combobox", { name: "Выбрать шаблон" }).selectOption({ label: "Моя анкета" });
  await page.getByRole("button", { name: "Применить шаблон" }).click();
  await expect(page.getByLabel("Ширина, px")).toHaveValue("640");
  await page.locator("#file").setInputFiles(await picture(page, 640, 480));
  await page.getByRole("button", { name: "Подготовить копию" }).click();
  await expect(page.locator("#save")).toBeVisible();
  await text.fill("JPG 800×600 до 300 КБ, фон белый или синий");
  await page.getByRole("button", { name: "Применить", exact: true }).click();
  await expect(page.getByText(/Не удалось однозначно разобрать/)).toBeVisible();
  await expect(page.getByLabel("Ширина, px")).toHaveValue("640");
  await expect(page.locator("#save")).toBeVisible();
  await text.fill("JPG 800×600 до 300 КБ");
  await page.getByRole("button", { name: "Применить", exact: true }).click();
  await expect(page.locator("#save")).toBeHidden();
  await expect(page.getByLabel("Ширина, px")).toHaveValue("800");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Моя анкета");
  await page.reload();
  await expect(text).toHaveValue("");
  await page.getByText("Шаблоны требований", { exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Выбрать шаблон" }).getByRole("option", { name: "Моя анкета" })).toHaveCount(0);
});

test("перетаскивание рамки мышью и изменение масштаба", async ({ page }) => {
  await page.goto("/#/requirements");
  await page.locator("#file").setInputFiles(await stripePhoto(page));
  await page.getByLabel("Ручное кадрирование").check();
  const area = page.getByRole("button", { name: "Область кадрирования" });
  await area.scrollIntoViewIfNeeded();
  const original = (await area.boundingBox())!;
  await page.mouse.move(original.x + original.width / 2, original.y + original.height / 2);
  await page.mouse.down();
  await page.mouse.move(original.x + original.width / 2, original.y + original.height / 2 - 100, { steps: 8 });
  await page.mouse.up();
  expect((await area.boundingBox())!.y).toBeLessThan(original.y - 20);
  await page.getByLabel("Масштаб кадрирования").press("End");
  expect((await area.boundingBox())!.width).toBeLessThan(original.width / 2);
  await page.getByRole("button", { name: "По центру" }).click();
  expect((await area.boundingBox())!.width).toBeCloseTo(original.width, 0);
});

test("касание перемещает рамку и выбранный фрагмент", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Для эмуляции движения пальца используется CDP");
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/#/requirements");
  await page.locator("#file").setInputFiles(await stripePhoto(page));
  await page.getByLabel("Ручное кадрирование").check();
  const area = page.getByRole("button", { name: "Область кадрирования" });
  await area.press("Home");
  await page.locator("#crop-stage").evaluate(el => el.scrollIntoView({ block: "center" }));
  const before = (await area.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const x = before.x + before.width / 2, y = before.y + before.height / 2;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + 100 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  expect((await area.boundingBox())!.y).toBeGreaterThan(before.y + 70);
  await page.getByRole("button", { name: "Подготовить копию" }).click();
  const result = await samples(page, await download(page, page.locator("#save")), [[400, 530]]);
  expect(result.pixels[0][2]).toBeGreaterThan(220);
});

test("на 390×844 выбор и повторная замена фото доступны с клавиатуры в первом экране", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/requirements");
  const choose = page.getByRole("button", { name: "Выбрать фото", exact: true });
  await expect(choose).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#file")).toHaveAttribute("aria-label", "Фотография для проверки");
  const first = await picture(page, 800, 600, "red", "тот же.jpg", "image/jpeg");
  await choose.focus();
  await expect(choose).toBeFocused();
  const firstPicker = page.waitForEvent("filechooser");
  await choose.press("Enter");
  await (await firstPicker).setFiles(first);
  const replace = page.getByRole("button", { name: "Заменить фото", exact: true });
  await expect(replace).toBeFocused();
  await expect(replace).toBeInViewport({ ratio: 1 });
  await expect(page.getByText("тот же.jpg", { exact: true })).toBeVisible();
  await expect(page.locator("#file")).toBeHidden();
  await page.getByRole("button", { name: "Подготовить копию" }).click();
  await expect(page.locator("#save")).toBeVisible();
  await replace.focus();
  await expect(replace).toBeFocused();
  const replacementPicker = page.waitForEvent("filechooser");
  await replace.press("Enter");
  await (await replacementPicker).setFiles(first);
  await expect(replace).toBeFocused();
  await expect(page.locator("#save")).toBeHidden();
  await expect(page.getByText("тот же.jpg", { exact: true })).toBeVisible();
});

test("ошибка замены явно сохраняет прежнюю работу и скрывает её скачивание до возврата", async ({ page }) => {
  await page.goto("/#/requirements");
  await page.locator("#file").setInputFiles(await picture(page, 800, 600, "red", "sample.png"));
  await page.getByRole("button", { name: "Подготовить копию" }).click();
  const save = page.getByRole("link", { name: "Скачать проверенное фото" });
  const original = await download(page, save);
  await page.locator("#file").setInputFiles({ name: "invalid.jpg", mimeType: "image/jpeg", buffer: Buffer.from("bad") });
  await expect(page.getByText(/Новое фото не загружено/).first()).toBeVisible();
  await expect(page.getByText("Предыдущее фото: sample.png", { exact: true })).toBeVisible();
  await expect(page.getByText("Все условия выполнены", { exact: true })).toBeHidden();
  await expect(save).toBeHidden();
  await expect(page.getByRole("button", { name: "Подготовить копию" })).toBeDisabled();
  await page.getByRole("button", { name: "Вернуться к предыдущему фото" }).click();
  expect(await download(page, save)).toEqual(original);
  await page.locator("#file").setInputFiles({ name: "invalid.jpg", mimeType: "image/jpeg", buffer: Buffer.from("bad") });
  await expect(save).toBeHidden();
  await page.locator("#file").setInputFiles(await picture(page, 800, 600, "blue", "new.png"));
  await expect(page.getByText("new.png", { exact: true })).toBeVisible();
  await expect(save).toBeHidden();
  await page.getByRole("button", { name: "Подготовить копию" }).click();
  expect(await download(page, save)).not.toEqual(original);
});

test("акцентные действия контрастны в обеих темах, пустая карточка уважает настройку лисёнка", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.goto("/#/requirements");
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    const choose = page.getByRole("button", { name: "Выбрать фото", exact: true });
    const style = await choose.evaluate(el => {
      const css = getComputedStyle(el);
      return { background: css.backgroundColor, color: css.color };
    });
    expect(style.background).toBe(theme === "light" ? "rgb(40, 59, 180)" : "rgb(183, 196, 255)");
    const luminance = (rgb: string) => {
      const [r, g, b] = rgb.match(/\d+/g)!.map(Number).map(n => { const s = n / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4; });
      return .2126 * r + .7152 * g + .0722 * b;
    };
    const colors = [luminance(style.background), luminance(style.color)].sort((a, b) => b - a);
    expect((colors[0] + .05) / (colors[1] + .05)).toBeGreaterThan(4.5);
  }
  await expect(page.locator("#requirements-fox")).toBeVisible();
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Что хотите сделать?");
  await page.getByLabel("Настройки").click();
  await expect(page.getByRole("checkbox")).toBeVisible();
  await page.getByRole("checkbox").click();
  await page.keyboard.press("Escape");
  await page.getByRole("region", { name: "Фото", exact: true }).getByRole("button", { name: "Ещё действия · 5" }).click();
  await page.getByRole("link", { name: "Фото по требованиям", exact: true }).click();
  await expect(page.locator("#requirements-fox")).toBeHidden();
  await expect(page.getByText(/JPG 800×600 до 300 КБ/)).toBeVisible();
});
