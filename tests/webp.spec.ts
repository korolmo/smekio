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
