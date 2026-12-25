import { test, expect, type Page } from "./browser";
import { documentFile, picture } from "./files";

test.use({ viewport: { width: 320, height: 568 } });

async function dropFiles(page: Page, count: number) {
  await page.evaluate(n => {
    const dataTransfer = new DataTransfer();
    for (let i = 0; i < n; i++) dataTransfer.items.add(new File(["pdf"], i + ".pdf", { type: "application/pdf" }));
    document.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true }));
  }, count);
}

for (const merge of [false, true]) {
  test(`ошибка выбора PDF видна рядом с кнопкой, повтор без перезагрузки · ${merge ? "объединить" : "разделить"}`, async ({ page }) => {
    await page.goto(merge ? "/#/pdf-merge" : "/#/pdf-split");
    const choose = page.getByRole("button", { name: "Выбрать PDF" });
    await expect(choose).toBeVisible();
    await dropFiles(page, merge ? 21 : 2);
    const alert = page.getByRole("alert");
    await expect(alert).toContainText(merge ? "до 20 PDF" : "нужен один PDF");
    await expect(alert).toBeInViewport({ ratio: 1 });
    await expect(choose).toBeInViewport({ ratio: 1 });
    const picker = page.waitForEvent("filechooser");
    await expect(choose).toBeFocused();
    await expect(page.locator(".fox")).toBeHidden();
    await page.keyboard.press("Enter");
    const first = await documentFile("договор.pdf", [300]);
    await (await picker).setFiles(merge ? [first, await documentFile("лист.pdf", [400])] : first);
    await expect(page.locator("#build")).toBeEnabled();
    await expect(alert).toBeHidden();
    await page.locator("#clear").click();
    await expect(page.locator(".fox")).toBeVisible();
  });
}

test("при отказе камеры можно сразу выбрать фотографию с клавиатуры", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { value: {
      getUserMedia: async () => { throw new DOMException("Denied", "NotAllowedError"); },
    } });
  });
  await page.goto("/#/scanner");
  await page.locator("#camera").press("Enter");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("доступа");
  await expect(alert).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".fox")).toBeHidden();
  const picker = page.waitForEvent("filechooser");
  await expect(page.locator("#choose")).toBeFocused();
  await page.keyboard.press("Enter");
  await (await picker).setFiles(await picture(page, 400, 300));
  await expect(page.locator(".corner").first()).toBeFocused();
  await expect(alert).toBeHidden();
  await page.locator("#remove").click();
  await expect(page.locator(".fox")).toBeVisible();
});

test("ожидание камеры и отмена доступны на первом экране", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: () => new Promise(() => {}) } });
  });
  await page.goto("/#/scanner");
  const camera = page.locator("#camera");
  await camera.press("Enter");
  await expect(page.locator("#busy")).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#stop")).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".fox")).toBeHidden();
  await page.locator("#stop").press("Enter");
  await expect(camera).toBeFocused();
  await expect(page.locator(".fox")).toBeVisible();
  await expect(page.locator("#busy")).toBeHidden();
});

test("на 320 × 480 кнопки первого выбора целиком видны без прокрутки", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  for (const [id, title] of [
    ["scanner", "Сканер"], ["pdf-merge", "Объединить PDF"], ["pdf-split", "Разделить PDF"],
    ["pdf-compress", "Сжать PDF"], ["ocr", "Распознать текст"], ["remove-bg", "Убрать фон"], ["products", "Фото товаров"],
    ["photo-pdf", "Фото в PDF"], ["compress", "Сжать фото"], ["resize", "Изменить размер и формат"],
    ["hide", "Скрыть данные"], ["measure", "Размеры на фото"],
  ]) {
    await page.goto("/#/" + id);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await page.evaluate(() => document.fonts.ready);
    const button = page.locator(id === "measure" ? "#start" : "#choose");
    const box = (await button.boundingBox())!;
    expect.soft(box.y + box.height, title).toBeLessThanOrEqual(480);
    expect.soft(box.y, title).toBeGreaterThanOrEqual(0);
    expect.soft(box.height, title).toBeGreaterThanOrEqual(44);
  }
});
