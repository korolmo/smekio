import { test, expect } from "./browser";
import { picture } from "./files";

for (const tool of ["resize", "hide"] as const) {
  for (const width of [320, 390, 768, 1440]) {
    test(`${tool}: выбор и сохранение, ${width}px`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => localStorage.setItem("smekio.preferences.v1", JSON.stringify({ theme: "light", fox: true })));
      await page.goto(`/#/${tool}`);
      const choose = page.getByRole("button", { name: "Выбрать фото" });
      const stage = page.locator("#drop");
      const settings = page.locator(".settings");
      await expect(page.getByText("Фото обрабатываются на устройстве", { exact: true })).toBeVisible();
      await expect(page.locator(".photo-heading .tool-icon")).toBeVisible();
      await expect(stage).toContainText("JPG, PNG или WebP");
      await expect(stage).toContainText("16 Мп и 8192 px");
      await expect(stage).not.toContainText("20 МиБ");
      await expect(stage.locator(".fox")).toBeVisible();
      await expect(stage.locator(".fox")).toHaveCSS("background-position", tool === "resize" ? /^0(?:px|%) 100%$/ : "100% 100%");
      if (width <= 800) expect((await choose.boundingBox())!.y).toBeLessThan((await settings.boundingBox())!.y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const chooser = page.waitForEvent("filechooser");
      await choose.focus();
      await expect(choose).toBeFocused();
      await page.keyboard.press("Enter");
      await (await chooser).setFiles(await picture(page, 300, 200, "red", `${"длинноеимя".repeat(15)}.png`));
      if (tool === "resize") {
        await page.locator("#width").fill("150");
      } else {
        const surface = page.getByRole("application", { name: "Области на фото" });
        await surface.focus();
        await page.keyboard.press("Home");
        await page.keyboard.press("Enter");
        await page.keyboard.press("Shift+ArrowRight");
        await page.keyboard.press("Shift+ArrowDown");
        await page.keyboard.press("Enter");
      }
      await page.getByRole("button", { name: "Создать копию" }).press("Enter");
      const save = page.getByRole("link", { name: "Скачать копию" });
      await expect(save).toBeVisible();
      await expect(save).toBeFocused();
      await expect(settings.locator(".main:visible")).toHaveCount(1);
      const actions = settings.locator(".photo-actions");
      await expect(actions).toContainText("Копия готова");
      await expect(actions).toContainText(/байт/);
      const bytes = await save.evaluate(async (link: HTMLAnchorElement) => (await (await fetch(link.href)).blob()).size);
      expect((await actions.locator("#hint").innerText()).replace(/\s/g, "")).toContain(String(bytes));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.screenshot({ path: info.outputPath("ready.png"), fullPage: true });
      if (tool === "resize") await page.locator("#width").fill("140");
      else await page.getByRole("button", { name: "Отменить последнее" }).click();
      await expect(save).toBeHidden();
      await expect(page.locator("#save[href]")).toHaveCount(0);
    });
  }
  test(`${tool}: тёмная тема без лисёнка`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("smekio.preferences.v1", JSON.stringify({ theme: "dark", fox: false })));
    await page.setViewportSize({ width: 390, height: 900 });
    // Visit another photo editor first to exercise shared style order.
    await page.goto("/#/compress");
    await expect(page.locator("#choose")).toBeVisible();
    await page.evaluate((name) => { location.hash = `/${name}`; }, tool);
    await expect(page.getByRole("heading", { name: tool === "resize" ? "Изменить размер и формат" : "Скрыть данные" })).toBeVisible();
    await expect(page.locator(".fox")).toBeHidden();
    await expect(page.getByText("Фото обрабатываются на устройстве", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe(await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
}
