import { test, expect, type Page } from "./browser";

test("подсказки размера, стрелки и сброса масштаба различаются", async ({ page }) => {
  await photo(page);
  await expect(page.getByRole("button", {name: "Фото целиком"})).toBeVisible();
  await expect(page.locator("#hint")).toContainText("начало и конец измерения");
  await page.locator("#keyboard-add").click();
  await expect(page.getByLabel("Длина по рулетке")).toBeVisible();
  await expect(page.locator("#units")).toBeVisible();
  await page.locator("#value").fill("94");
  await page.locator("#value").press("Enter");
  await page.locator("#callout").click();
  await expect(page.locator("#hint")).toContainText("место для текста");
  await page.getByRole("button", {name: "Добавить стрелку с текстом"}).click();
  await expect(page.getByLabel("Текст к стрелке")).toBeVisible();
  await expect(page.locator("#units")).toBeHidden();
  await page.locator("#value").fill("Здесь плинтус");
  await page.locator("#value").press("Enter");
  await expect(page.getByRole("listitem")).toHaveText(["94 см", "Здесь плинтус"]);
  await page.locator("#plus").click();
  await page.getByRole("button", {name: "Фото целиком"}).click();
  await expect(page.getByRole("listitem")).toHaveCount(2);
});

test("отмена указателя не добавляет запись истории", async ({ page }) => {
  await photo(page);
  await page.locator("#keyboard-add").click();
  await page.locator("#value").fill("94");
  await page.locator("#value").press("Enter");
  const box = (await page.locator("#photo").boundingBox())!,
    s = Math.min(box.width / 512, box.height / 382),
    x = box.x + (box.width - 512 * s) / 2 + 0.25 * 512 * s,
    y = box.y + (box.height - 382 * s) / 2 + 0.45 * 382 * s;
  await page
    .locator("#photo")
    .evaluate((element) =>
      element.addEventListener(
        "pointerdown",
        (event) =>
          element.setAttribute(
            "data-pointer",
            String((event as PointerEvent).pointerId),
          ),
        { once: true },
      ),
    );
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 50, y + 25, { steps: 4 });
  const pointerId = Number(
    await page.locator("#photo").getAttribute("data-pointer"),
  );
  await page.locator("#photo").dispatchEvent("pointercancel", { pointerId });
  await page.mouse.up();
  await page.locator("#undo").click();
  await expect(page.getByRole("listitem")).toHaveCount(0);
});

test("телефон: исправление двух размеров и выноски, уменьшенная высота ввода", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await photo(page);
  for (const entry of ["94", "150"]) {
    await page.locator("#keyboard-add").click();
    await page.locator("#value").fill(entry);
    await page.locator("#value").press("Enter");
  }
  await page.locator("#callout").click();
  await page.locator("#keyboard-add").click();
  await page.locator("#value").fill("Здесь плинтус");
  await page.locator("#value").press("Enter");
  for (const [oldValue, newValue] of [
    ["94 см", "95"],
    ["150 см", "151"],
    ["Здесь плинтус", "Плинтус справа"],
  ]) {
    await page.getByRole("button", { name: oldValue, exact: true }).click();
    await page.locator("#edit").click();
    await page.setViewportSize({ width: 320, height: 350 });
    await page.locator("#value").fill(newValue);
    await expect(page.getByRole("button", { name: "Готово" })).toBeInViewport();
    await expect(
      page.getByRole("button", { name: "Отмена", exact: true }),
    ).toBeInViewport();
    await page.locator("#value").press("Enter");
    await page.setViewportSize({ width: 320, height: 568 });
  }
  await expect(page.getByRole("listitem")).toHaveText([
    "95 см",
    "151 см",
    "Плинтус справа",
  ]);
});
async function photo(page: Page) {
  await page.goto("/#/measure");
  const bytes = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 382;
    const x = c.getContext("2d")!;
    x.fillStyle = "#b8c5d2";
    x.fillRect(0, 0, 512, 382);
    return Array.from(
      Uint8Array.from(atob(c.toDataURL("image/png").split(",")[1]), (s) =>
        s.charCodeAt(0),
      ),
    );
  });
  await page.locator("#file").setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(bytes),
  });
  await expect(page.locator("#photo")).toBeVisible();
}
test("локально: ошибка файла и отказ камеры сохраняют пометки", async ({
  page,
  context,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: () => Promise.reject(new Error("Камера недоступна")),
      },
    }),
  );
  await photo(page);
  await context.setOffline(true);
  await page.locator("#keyboard-add").click();
  await page.locator("#value").fill("94");
  await page.locator("#value").press("Enter");
  await page.locator("#file").setInputFiles({
    name: "bad.png",
    mimeType: "image/png",
    buffer: Buffer.from("invalid"),
  });
  await expect(page.getByRole("status")).toContainText("статический JPG");
  await expect(page.getByRole("listitem")).toHaveText("94 см");
  await page.locator("#camera").click();
  await expect(page.getByRole("status")).toContainText("Камера недоступна");
  await expect(page.getByRole("listitem")).toHaveText("94 см");
});
test("планшет: перенос конца, лупа, отмена и повтор за один шаг", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await photo(page);
  await page.locator("#keyboard-add").click();
  await page.locator("#value").fill("94");
  await page.locator("#value").press("Enter");
  const box = (await page.locator("#photo").boundingBox())!,
    s = Math.min(box.width / 512, box.height / 382),
    x = box.x + (box.width - 512 * s) / 2 + 0.25 * 512 * s,
    y = box.y + (box.height - 382 * s) / 2 + 0.45 * 382 * s;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 55, y + 25, { steps: 5 });
  await page.screenshot({
    path: `test-results/loupe-${test.info().project.name}.png`,
    fullPage: true,
  });
  await page.mouse.up();
  await page.locator("#undo").click();
  await expect(page.getByRole("listitem")).toHaveText("94 см");
  await page.locator("#redo").click();
  await expect(page.getByRole("listitem")).toHaveText("94 см");
  await page.locator("#plus").click();
  await page.locator("#fit").click();
  await expect(page.getByRole("listitem")).toHaveText("94 см");
});
test("две точки дают подпись; правки и отмена", async ({ page }) => {
  await photo(page);
  const canvas = page.locator("#photo"),
    box = (await canvas.boundingBox())!;
  await canvas.click({
    position: { x: box.width * 0.35, y: box.height * 0.4 },
  });
  await canvas.click({
    position: { x: box.width * 0.65, y: box.height * 0.4 },
  });
  await page.locator("#value").fill("94");
  await page.locator("#value").press("Enter");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("listitem")).toHaveText("94 см");
  await page.locator("#keyboard-add").click();
  await page.locator("#value").fill("150");
  await page.getByRole("button", { name: "Готово" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(2);
  await page.locator("#callout").click();
  await page.locator("#keyboard-add").click();
  await page.locator("#value").fill("Здесь плинтус");
  await page.getByRole("button", { name: "Готово" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(3);
  await page.locator("#undo").click();
  await expect(page.getByRole("listitem")).toHaveCount(2);
  await page.locator("#redo").click();
  await expect(page.getByRole("listitem")).toHaveCount(3);
  await page.getByRole("button", { name: "94 см" }).click();
  await page.locator("#edit").click();
  await page.locator("#value").fill("95");
  await page.getByRole("button", { name: "Готово" }).click();
  await expect(page.getByRole("listitem").first()).toHaveText("95 см");
});
for (const [width, height] of [
  [320, 568],
  [390, 844],
  [768, 1024],
  [1440, 900],
])
  test(`область ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await photo(page);
    await page.locator("#keyboard-add").click();
    await page.getByRole("button", { name: "мм", exact: true }).click();
    await page.locator("#value").fill("12 345,6");
    await expect(page.getByRole("button", { name: "Готово" })).toBeInViewport();
    await expect(
      page.getByRole("button", { name: "Отмена", exact: true }),
    ).toBeInViewport();
    await page.screenshot({
      path: `test-results/input-${width}-${test.info().project.name}.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Готово" }).click();
    await expect(page.getByRole("listitem")).toHaveText("12 345,6 мм");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/editor-${width}-${test.info().project.name}.png`,
      fullPage: true,
    });
  });
