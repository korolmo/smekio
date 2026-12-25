import { test, expect } from "./browser";
import { documentFile, picture } from "./files";

const tools = [
  { id: "scanner", name: "Сканер", limits: /20 МиБ.*16 Мп.*8192 px/ },
  { id: "pdf-merge", name: "Объединить PDF", limits: /20 документов.*32 МиБ.*64 МиБ.*500 страниц.*96 МиБ/ },
  { id: "pdf-split", name: "Разделить PDF", limits: /32 МиБ.*500 страниц.*96 МиБ/ },
] as const;

for (const tool of tools) {
  for (const width of [320, 390, 768, 1440]) {
    test(`${tool.id}: выбор и результат, ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => localStorage.setItem("smekio.preferences.v1", JSON.stringify({ theme: "light", fox: true })));
      await page.goto("/#/tools");
      await page.getByRole("button", { name: "Все 13 инструментов" }).click();
      await page.getByRole("link", { name: tool.name, exact: true }).click();
      await expect(page.locator(".photo-heading .tool-icon")).toBeVisible();
      await expect(page.locator(".intro .secure")).toBeVisible();
      await expect(page.locator("main .secure")).toHaveCount(1);
      const drop = page.locator("#drop"), settings = page.locator(".settings"), choose = page.locator("#choose");
      await expect(drop.locator(".fox")).toBeVisible();
      await expect(drop).toContainText(tool.limits);
      if (width <= 800) expect((await choose.boundingBox())!.y).toBeLessThan((await settings.boundingBox())!.y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const picker = page.waitForEvent("filechooser");
      await choose.press("Enter");
      const name = "длинноеимядокумента".repeat(7);
      if (tool.id === "scanner") {
        await (await picker).setFiles(await picture(page, 300, 200, "red", `${name}.png`));
        const corner = page.locator(".corner").first();
        await expect(corner).toBeFocused();
        await corner.press("ArrowRight");
        await page.locator("#rectify").press("Enter");
        await expect(page.locator("#color")).toBeFocused();
        await page.locator("#enhance").press("Enter");
        await expect(page.locator("#enhance")).toHaveAttribute("aria-pressed", "true");
        await expect(page.locator("main .main:visible")).toHaveCount(1);
        await expect(page.locator("#send-pdf")).toBeVisible();
      } else {
        const first = await documentFile(`${name}.pdf`, [200, 300]);
        await (await picker).setFiles(tool.id === "pdf-merge" ? [first, await documentFile("second.pdf", [400])] : first);
        const build = page.locator("#build"), save = page.locator("#save");
        await expect(build).toBeEnabled();
        if (tool.id === "pdf-split") await page.locator("#mode").selectOption("pages");
        await build.press("Enter");
        await expect(save).toBeVisible();
        await expect(save).toBeFocused();
        await expect(settings.locator(".main:visible")).toHaveCount(1);
        await expect(save).toContainText(tool.id === "pdf-merge" ? "Скачать PDF" : "Скачать ZIP");
        const bytes = await save.evaluate(async (link: HTMLAnchorElement) => (await (await fetch(link.href)).blob()).size);
        expect((await page.locator("#size").innerText()).replace(/\s/g, "")).toContain(String(bytes));
        await expect(page.locator("#size")).toContainText(/байт/);
        if (tool.id === "pdf-merge") await page.locator("#documents li").last().getByRole("button", { name: /Выше/ }).press("Enter");
        else await page.locator("#ranges").fill("1");
        await expect(save).toBeHidden();
        await expect(page.locator("#save[href]")).toHaveCount(0);
      }
      await expect(drop.locator(".fox")).toBeHidden();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
  }
}

test("тёмная тема без лисёнка и смена инструментов в одной вкладке", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("smekio.preferences.v1", JSON.stringify({ theme: "dark", fox: false })));
  await page.goto("/#/compress");
  await expect(page.locator("#choose")).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const tool of tools) {
      await page.evaluate(id => { location.hash = `/${id}`; }, tool.id);
      await expect(page.getByRole("heading", { name: tool.name, exact: true })).toBeVisible();
      await expect(page.locator(".fox")).toBeHidden();
      await expect(page.locator(".intro .secure")).toBeVisible();
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("dark");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (width <= 800) {
        expect((await page.locator("#choose").boundingBox())!.y).toBeLessThan((await page.locator(".settings").boundingBox())!.y);
      }
    }
  }
});
