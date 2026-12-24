import { test, expect } from "./browser";
import { download, picture } from "./files";

// Временный профиль Firefox по умолчанию открывает сохранённый WebP во вкладке
// без события download. Для проверки байтов запрашиваем обычное скачивание.
test.use({
  launchOptions: { firefoxUserPrefs: { "browser.download.viewableInternally.enabledTypes": "" } },
});
test("WebP в замерах только с согласием, источник не меняется", async ({ page }) => {
  await page.goto("/#/compress");
  await page
    .locator("#file")
    .setInputFiles(await picture(page, 320, 200, "lime", "a.webp", "image/webp"));
  await page.locator("#apply").click();
  const webp = await download(page, page.locator("#save"));
  expect(webp.toString("ascii", 8, 12)).toBe("WEBP");
  page.once("dialog", (d) => d.dismiss());
  await page.locator("#continue").click();
  await expect(page.locator("#notice")).toContainText("отменено");
  page.once("dialog", (d) => d.accept());
  await page.locator("#continue").click();
  await expect(page.locator("#resolution")).toHaveText("320 × 200 px");
  await page.goBack();
  expect((await download(page, page.locator("#save"))).equals(webp)).toBe(true);
  await page.locator("#singlePdf").click();
  await page.locator("#send-pdf").click();
  await expect(page.locator('#pages [data-state="ready"]')).toContainText("a-копия.webp");
  await page.locator("#build").click();
  expect((await download(page, page.locator("#save"))).toString("latin1")).toContain("/Count 1");
});

test("смена формата на WebP сохраняет прозрачность, подмена формата недопустима", async ({ page }) => {
  await page.goto("/#/resize");
  const supported = await page.evaluate(() =>
    document.createElement("canvas").toDataURL("image/webp").startsWith("data:image/webp")
  );
  await page.locator("#format").selectOption("webp");
  await page.locator("#file").setInputFiles(await picture(page, 120, 80, "transparent"));
  await page.locator("#apply").click();
  if (!supported) {
    await expect(page.locator("#error")).toContainText("формат");
    await expect(page.locator("#save[href]")).toHaveCount(0);
    return;
  }
  const bytes = await download(page, page.locator("#save"));
  expect(bytes.toString("ascii", 8, 12)).toBe("WEBP");
  expect(await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(data)]));
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return ctx.getImageData(0, 0, 1, 1).data[3];
  }, [...bytes])).toBe(0);
});
