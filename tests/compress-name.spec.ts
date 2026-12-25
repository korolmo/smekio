import { test, expect } from "./browser";
import { download, picture } from "./files";

// As in webp.spec.ts, ask Firefox to save WebP as a file.
test.use({
  launchOptions: { firefoxUserPrefs: { "browser.download.viewableInternally.enabledTypes": "" } },
});

for (const [kind, extension] of [["jpeg", "jpg"], ["png", "png"], ["webp", "webp"]]) {
  for (const batch of [false, true]) test(`имя и байты ${kind}, ${batch ? "серия" : "одно фото"}`, async ({ page }) => {
    await page.goto("/#/compress");
    const file = await picture(page, 160, 100, "red", "sample.png");
    await page.locator("#file").setInputFiles(batch ? [file, file] : file);
    await page.getByRole("button", { name: "Авто", exact: true }).click();
    await page.locator("#format").selectOption(kind);
    await page.locator(batch ? "#batchApply" : "#apply").click();
    const transfer = page.getByRole("button", { name: /Изменить размер и формат/ }).first();
    await expect(transfer).toBeVisible({ timeout: 15000 });
    const save = batch ? page.locator("#batchList a[download]").first() : page.locator("#save");
    const name = "sample-копия." + extension;
    await expect(save).toHaveAttribute("download", name);
    const bytes = await download(page, save);
    await transfer.click();
    await expect(page.locator("#name")).toHaveText(name);
    await page.locator("#apply").click();
    expect(await download(page, page.locator("#save"))).toEqual(bytes);
  });
}
