import { test, expect } from "./browser";
import { download, picture } from "./files";
test("повреждённую страницу исключаем только по подтверждению", async ({ page }) => {
  await page.goto("/#/photo-pdf");
  const a = await picture(page),
    bad = { ...a, name: "ошибка.png", buffer: Buffer.from("bad") };
  await page.locator("#file").setInputFiles([a, bad, a]);
  await page.locator("#build").click();
  await expect(page.locator("#excluded")).toContainText("2. ошибка.png");
  await page.keyboard.press("Escape");
  await expect(page.locator("#save")).toBeHidden();
  await page.locator("#build").click();
  await page.locator("#skip").click();
  expect((await download(page, page.locator("#save"))).toString("latin1")).toContain("/Count 2");
  await page.getByRole("button", { name: "Повторить, страница 2" }).click();
  await expect(page.locator("#save")).not.toHaveAttribute("href", /.+/);
  await page.getByRole("button", { name: "Удалить, страница 2" }).click();
  await expect(page.locator("#count")).toHaveText("2 страницы");
});
test("уход во время кодирования второго листа отменяет результат", async ({ page }) => {
  await page.goto("/#/photo-pdf");
  const a = await picture(page);
  await page.locator("#file").setInputFiles([a, a]);
  await expect(page.locator("#build")).toBeEnabled();
  await page.evaluate(() => {
    const toBlob = HTMLCanvasElement.prototype.toBlob;
    let index = 0;
    HTMLCanvasElement.prototype.toBlob = function (cb, ...args) {
      if (++index === 2) {
        HTMLCanvasElement.prototype.toBlob = toBlob;
        toBlob.call(this, (b) => Reflect.set(window, "resumePage", () => cb(b)), ...args);
      } else toBlob.call(this, cb, ...args);
    };
  });
  await page.locator("#build").click();
  await page.waitForFunction(() => Reflect.has(window, "resumePage"));
  await page.locator("header a").first().click();
  await page.evaluate(() => Reflect.get(window, "resumePage")());
  await page.goBack();
  await expect(page.locator("#save")).toBeHidden();
  await page.locator("#build").click();
  await expect(page.locator("#save")).toBeVisible();
  await page.getByRole("button", { name: "Повернуть, страница 1" }).click();
  await expect(page.locator("#save")).not.toHaveAttribute("href", /.+/);
});
