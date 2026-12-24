import { test, expect } from "./browser";
import { download, picture } from "./files";
for (const n of [500000, 499999, 500001])
  test("граница 500 КБ — " + n, async ({ page }) => {
    await page.goto("/#/compress");
    await expect(page.locator("h1:visible")).toHaveText("Сжать фото");
    const img = await picture(page);
    img.buffer = Buffer.concat([img.buffer, Buffer.alloc(n - img.buffer.length)]);
    await page.locator('[data-limit="500"]').click();
    await page.locator("#file").setInputFiles(img);
    await page.locator("#apply").click();
    await expect(page.locator("#status")).toHaveText(n <= 500000 ? "Уже подходит" : "Копия готова");
    const bytes = await download(page, page.locator("#save"));
    expect(bytes.length).toBeLessThanOrEqual(500000);
    if (n <= 500000) expect(bytes.equals(img.buffer)).toBe(true);
    await page.locator("header a").first().click();
    await page.goBack();
    expect((await download(page, page.locator("#save"))).equals(bytes)).toBe(true);
  });
test("JPG требует согласия на фон, превью соответствует скачанным байтам", async ({ page }) => {
  await page.goto("/#/compress");
  await page.locator("#file").setInputFiles(await picture(page, 300, 200, "transparent"));
  await page.locator("#format").selectOption("jpeg");
  await expect(page.locator("#apply")).toBeDisabled();
  await page.locator("#accept").check();
  await page.locator("#apply").click();
  const data = await download(page, page.locator("#save"));
  expect(data.readUInt16BE()).toBe(0xffd8);
  const preview = await page
    .locator("#copy")
    .evaluate(async (img: HTMLImageElement) =>
      Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer())),
    );
  expect(data.equals(Buffer.from(preview))).toBe(true);
});
