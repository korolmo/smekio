import { test, expect } from "./browser";
import { picture } from "./files";
test("расчёт не возвращается после закрытия, переход на пустой инструмент снимает старое состояние", async ({
  page,
}) => {
  await page.goto("/#/measure");
  await page.locator("#file").setInputFiles(await picture(page));
  await page.locator("#save").click();
  await page.locator("#check-furniture").click();
  await page.locator("#room-1").fill("99");
  await page.evaluate(() => (location.hash = "/tools"));
  await expect(page.locator("article a")).toHaveCount(3);
  await page.goBack();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await page.locator("#save").click();
  await page.locator("#check-furniture").click();
  await expect(page.locator("#room-1")).toHaveValue("");
});
test("при повторном входе в PDF создаются только видимые миниатюры", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/photo-pdf");
  const a = await picture(page);
  await page.locator("#file").setInputFiles(Array.from({ length: 20 }, () => a));
  await expect(page.locator("#build")).toBeEnabled();
  await page.locator("header a").first().click();
  await page.goBack();
  await expect(page.locator("#pages li")).toHaveCount(20);
  const visible = page.locator("#pages canvas").first();
  await expect.poll(() => visible.evaluate((c: HTMLCanvasElement) => c.width)).toBe(180);
  const last = page.locator("#pages canvas").last();
  expect(await last.evaluate((c: HTMLCanvasElement) => c.width)).toBe(0);
  await last.scrollIntoViewIfNeeded();
  await expect.poll(() => last.evaluate((c: HTMLCanvasElement) => c.width)).toBe(180);
});
