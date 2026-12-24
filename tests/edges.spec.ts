import { test, expect } from "./browser";
import { download, picture } from "./files";
test("повторная передача JPEG с EXIF 6 и отмена во время открытия", async ({ page }) => {
  await page.goto("/#/compress");
  const a = await picture(page, 120, 80, "blue", "a.jpg", "image/jpeg");
  const exif = Buffer.from(
    "ffe1002245786966000049492a0008000000010012010300010000000600000000000000",
    "hex",
  );
  a.buffer = Buffer.concat([a.buffer.subarray(0, 2), exif, a.buffer.subarray(2)]);
  await page.locator("#file").setInputFiles(a);
  await page.locator("#apply").click();
  await page.evaluate(() => {
    const original = window.createImageBitmap.bind(window);
    window.createImageBitmap = (async (...args: Parameters<typeof createImageBitmap>) => {
      window.createImageBitmap = original;
      const b = await original(...args);
      await new Promise<void>((r) => Reflect.set(window, "resumeTransfer", r));
      return b;
    }) as typeof createImageBitmap;
  });
  await page.locator("#continue").click();
  await page.waitForFunction(() => Reflect.has(window, "resumeTransfer"));
  await page.locator("#notice button").click();
  await page.evaluate(() => Reflect.get(window, "resumeTransfer")());
  expect((await download(page, page.locator("#save"))).equals(a.buffer)).toBe(true);
  await page.locator("#continue").click();
  await expect(page.locator("#resolution")).toHaveText("80 × 120 px");
  await page.goBack();
  expect((await download(page, page.locator("#save"))).equals(a.buffer)).toBe(true);
});
test("отмена системной отправки не меняет готовый файл", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(navigator, "share", {
      value: async () => {
        throw new DOMException("Отмена", "AbortError");
      },
      configurable: true,
    });
  });
  await page.goto("/#/compress");
  const img = await picture(page, 300, 200, "transparent");
  await page.locator("#file").setInputFiles(img);
  await page.locator("#pngMode").selectOption("max");
  await page.locator('[data-mode="auto"]').click();
  await page.locator("#apply").click();
  await page.locator("#share").click();
  await expect(page.locator("#error")).toBeHidden();
  const png = await download(page, page.locator("#save"));
  expect(png.readUInt32BE()).toBe(0x89504e47);
  await expect(page.locator("#copy")).toBeVisible();
});
test("проверка узкой страницы, сброс полей и согласие на прозрачность", async ({ page }) => {
  await page.goto("/#/photo-pdf");
  const a = await picture(page, 8192, 1, "transparent");
  await page.locator("#file").setInputFiles(a);
  await page.locator("#accept").check();
  await page.locator("#format").selectOption("photo");
  await expect(page.locator("#pages")).toContainText("A4");
  await expect(page.locator("#build")).toBeDisabled();
  await page.locator("#format").selectOption("a4");
  await page.locator("#margin").selectOption("0");
  await page.locator("#build").click();
  await expect(page.locator("#save")).toBeVisible();
  await page.locator("#file").setInputFiles(a);
  await expect(page.locator("#accept")).not.toBeChecked();
  await expect(page.locator("#save")).not.toHaveAttribute("href", /.+/);
});
