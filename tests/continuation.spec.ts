import { test, expect } from "./browser";
import { download, picture } from "./files";
test("пример загружается по запросу, недостижимый лимит, масштаб и повтор", async ({ page }) => {
  test.setTimeout(60000);
  const resources: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("lighthouse")) resources.push(r.url());
  });
  await page.goto("/#/compress");
  await page.locator('[data-limit="custom"]').click();
  await page.locator("#custom").fill("1");
  expect(resources).toEqual([]);
  await page.locator("#demo").click();
  await page.locator("#apply").click();
  await expect(page.locator("#alternatives")).toBeVisible();
  await expect(page.locator("#save")).toBeHidden();
  expect(resources).toHaveLength(1);
  await page.locator("#higher").click();
  const bytes = await download(page, page.locator("#save"));
  expect(bytes.length).toBeLessThanOrEqual(
    Number(await page.locator("#custom").inputValue()) * 1000,
  );
  await page.locator("#zoom").click();
  await page.locator("#split").press("ArrowRight");
  await expect(page.locator("#split")).toHaveValue("51");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator("#zoom").click();
  await expect
    .poll(() =>
      page.locator("#frame").evaluate((e) => e.clientWidth <= e.parentElement!.clientWidth),
    )
    .toBe(true);
});
test("20 МиБ + 1 проходит через сжатие и отклоняется получателями", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/#/compress");
  const a = await picture(page);
  a.buffer = Buffer.concat([a.buffer, Buffer.alloc(20 * 1024 * 1024 + 1 - a.buffer.length)]);
  await page.locator('[data-limit="custom"]').click();
  await page.locator("#custom").fill("25000");
  await page.locator("#file").setInputFiles(a);
  await page.locator("#apply").click();
  await page.locator("#continue").click();
  await expect(page.locator("#notice")).toContainText("20 МиБ");
  await expect(page.locator("#save")).toBeVisible();
  await page.locator("#singlePdf").click();
  await page.locator("#send-pdf").click();
  await expect(page.locator("#pages")).toContainText("20 МиБ");
  await expect(page.locator("#build")).toBeDisabled();
});
test("отмена серии при отложенном кодировании и возобновление", async ({ page }) => {
  await page.goto("/#/compress");
  const a = await picture(page);
  await page.locator("#file").setInputFiles([a, a, a]);
  await page.locator('[data-mode="manual"]').click();
  await page.locator("#format").selectOption("jpeg");
  await page.evaluate(() => {
    let index = 0;
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, ...args) {
      if (++index === 2) {
        HTMLCanvasElement.prototype.toBlob = encode;
        encode.call(this, (b) => Reflect.set(window, "late", () => cb(b)), ...args);
      } else encode.call(this, cb, ...args);
    };
  });
  await page.locator("#batchApply").click();
  await page.waitForFunction(() => Reflect.has(window, "late"));
  await page.locator("#batchCancel").click();
  await page.evaluate(() => Reflect.get(window, "late")());
  await expect(page.locator("#batchSummary")).toContainText("1 из 3 готовы");
  await expect(page.locator("#batchZip")).toBeVisible();
  await page.locator("#batchRetry").click();
  await expect(page.locator("#batchSummary")).toContainText("3 из 3 готовы");
  await expect(page.locator("#batchZip")).toBeVisible();
});

test("подписи сравнения помещаются в свои кнопки рядом с масштабом", async ({ page }) => {
  await page.goto("/#/compress");
  await page.locator("#file").setInputFiles(await picture(page));
  await page.locator("#apply").click();
  const buttons = page.locator("#comparison button");
  await expect(buttons.first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [390, 320, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const clipped = await buttons.evaluateAll(items => items.filter(button => {
      const box = button.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(button);
      const text = range.getBoundingClientRect();
      return text.left < box.left + 3 || text.right > box.right - 3 || box.height < 44;
    }).map(button => button.textContent));
    expect(clipped, width + " px").toEqual([]);
    await expect(page.locator("#zoom")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test("после сжатия на телефоне выбор фото идёт раньше настроек PDF", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/compress");
  await expect(page.locator("#choose")).toBeVisible();
  await page.getByRole("link", { name: "Все инструменты" }).click();
  await page.getByRole("link", { name: "Собрать PDF", exact: true }).click();
  const options = page.locator("#settings summary");
  await expect(options).toBeVisible();
  for (const width of [390, 320, 768]) {
    await page.setViewportSize({ width, height: 844 });
    const choose = await page.locator("#choose").boundingBox();
    const settings = await options.boundingBox();
    expect(choose!.y + choose!.height, width + " px").toBeLessThan(settings!.y);
  }
});
