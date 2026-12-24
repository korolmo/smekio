import { test, expect } from "./browser";
import { download, picture } from "./files";
test("размеченный PNG переходит без изменения байтов, повтор не сбрасывает сжатие", async ({
  page,
}) => {
  await page.goto("/#/measure");
  await page.locator("#file").setInputFiles(await picture(page));
  await page.locator("#keyboard-add").click();
  await page.locator("#value").fill("94");
  await page.locator("#value").press("Enter");
  await page.locator("#save").click();
  await page.locator("#format").selectOption("image/png");
  const marked = await download(page, page.locator("#download"));
  const compress = page.getByRole("button", { name: "Сжать копию" });
  await expect(compress).toBeEnabled();
  await compress.click();
  await expect(page).toHaveURL(/#\/compress$/);
  await page.locator("#apply").click();
  expect((await download(page, page.locator("#save"))).equals(marked)).toBe(true);
  await page.goBack();
  await expect(page.locator("#marks")).toHaveText("94 см");
  await page.locator("#save").click();
  page.once("dialog", (d) => d.dismiss());
  await compress.click();
  await expect(page.locator("#export-status")).toContainText("занят");
  await page.goForward();
  expect((await download(page, page.locator("#save"))).equals(marked)).toBe(true);
});
