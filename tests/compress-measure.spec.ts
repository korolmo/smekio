import { test, expect } from "./browser";
import { download, picture } from "./files";
test("передача второй копии, её пиксели, возврат к ZIP и к разметке", async ({ page }) => {
  await page.goto("/#/compress");
  const files = [await picture(page), await picture(page, 320, 200, "blue")];
  await page.locator("#file").setInputFiles(files);
  await page.locator("#batchApply").click();
  const zip = await download(page, page.locator("#batchZip"));
  const transfer = page.getByRole("button", { name: /Нанести размеры/ }).nth(1);
  await expect(transfer).toBeVisible();
  await transfer.click();
  await expect(page).toHaveURL(/#\/measure$/);
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(page.locator("#resolution")).toHaveText("320 × 200 px");
  await expect
    .poll(() =>
      page
        .locator("#photo")
        .evaluate(
          (c: HTMLCanvasElement) =>
            c.getContext("2d")!.getImageData(c.width / 2, c.height / 2, 1, 1).data[2],
        ),
    )
    .toBe(255);
  await page.locator("#keyboard-add").click();
  await page.locator("#value").fill("94");
  await page.locator("#value").press("Enter");
  await page.getByRole("link", { name: /Вернуться к сжатию/ }).click();
  await expect(transfer).toBeFocused();
  expect((await download(page, page.locator("#batchZip"))).equals(zip)).toBe(true);
  await transfer.click();
  await expect(page.locator("#marks")).toHaveText("94 см");
  await page.goBack();
  await page.goForward();
  await expect(page.locator("#marks")).toHaveText("94 см");
});
test("одиночная копия, отмена замены, размер рабочего кадра", async ({ page }) => {
  await page.goto("/#/compress");
  await page.locator("#file").setInputFiles(await picture(page, 3000, 2000));
  await page.locator("#apply").click();
  await page.locator("#continue").click();
  await expect(page.locator("#resolution")).toHaveText("2449 × 1632 px");
  await page.locator("#keyboard-add").click();
  await page.locator("#value").fill("94");
  await page.goBack();
  await page.locator("#clear").click();
  await page.locator("#file").setInputFiles(await picture(page));
  await page.locator("#apply").click();
  page.once("dialog", (d) => d.dismiss());
  await page.locator("#continue").click();
  await expect(page.locator("#notice")).toContainText("отмен");
  await page.goForward();
  await expect(page.locator("#value")).toHaveValue("94");
});
