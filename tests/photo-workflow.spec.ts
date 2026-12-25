import { test, expect } from "./browser";
import { picture } from "./files";

for (const tool of ["compress", "photo-pdf"] as const) {
  for (const width of [320, 390, 768, 1440]) {
    test(`${tool}: выбор и сохранение, ${width}px`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/#/${tool}`);
      const choose = page.getByRole("button", { name: "Выбрать фото" });
      const settings = page.locator(".settings:visible");
      const stage = page.locator("#drop:visible");
      await expect(page.getByText("Фото обрабатываются на устройстве", { exact: true })).toBeVisible();
      await expect(stage).toContainText("JPG, PNG или WebP");
      await expect(stage).toContainText("16 Мп и 8192 px");
      if (tool === "photo-pdf") await expect(stage).toContainText("20 МиБ");
      if (width <= 800) expect((await choose.boundingBox())!.y).toBeLessThan((await settings.boundingBox())!.y);
      // В Chromium перехват диалога включается асинхронно, до работы с клавиатурой.
      const chooser = page.waitForEvent("filechooser");
      await choose.focus();
      await expect(choose).toBeFocused();
      await page.keyboard.press("Enter");
      await (await chooser).setFiles(await picture(page, 300, 200, "red", `${"длинноеимя".repeat(15)}.png`));
      await page.locator(tool === "compress" ? "#apply" : "#build").click();
      const save = page.locator("#save:visible");
      await expect(save).toBeVisible();
      await expect(settings.locator(".main:visible")).toHaveCount(1);
      await expect(settings).toContainText(/байт/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.screenshot({ path: info.outputPath("ready.png"), fullPage: true });
    });
  }
  test(`${tool}: тёмная тема без лисёнка`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("smekio.preferences.v1", JSON.stringify({ theme: "dark", fox: false })));
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(`/#/${tool}`);
    await expect(page.getByRole("button", { name: "Выбрать фото" })).toBeVisible();
    await expect(page.locator(".fox")).toBeHidden();
    await expect(page.getByText("Фото обрабатываются на устройстве", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe(await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
  });
}

test("серия: сохранение ZIP важнее повторного сжатия", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/#/compress");
  await page.locator("#file").setInputFiles(await Promise.all([
    picture(page, 300, 200, "red", "первый.png"),
    picture(page, 300, 200, "blue", "второй.png"),
  ]));
  await page.getByRole("button", { name: "Сжать серию" }).click();
  const zip = page.getByRole("link", { name: /Скачать 2 фото одним архивом/ });
  await expect(zip).toBeVisible();
  await expect(page.locator("#batchArchiveSize")).toContainText("байт");
  await expect(page.locator(".settings .main:visible")).toHaveCount(1);
  expect((await zip.boundingBox())!.y).toBeLessThan((await page.getByRole("button", { name: "Сжать серию" }).boundingBox())!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
