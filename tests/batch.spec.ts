import { test, expect } from "./browser";
import { download, picture } from "./files";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
test("30 снимков, 28 точных копий в ZIP, удаление и повтор ошибок", async ({ page }, info) => {
  test.setTimeout(90000);
  await page.goto("/#/compress");
  const a = await picture(page),
    b = await picture(page, 320, 200, "blue");
  const files = Array.from({ length: 30 }, (_, i) =>
    i === 8 || i === 20
      ? { ...a, buffer: Buffer.from("bad") }
      : { ...(i % 2 ? a : b), name: i < 2 ? "Кадр.png" : "фото" + i + ".png" },
  );
  await page.locator("#file").setInputFiles(files);
  await expect(page.locator("#batchApply")).toBeVisible();
  await page.locator("#batchApply").click();
  await expect(page.locator("#batchSummary")).toContainText("28 из 30 готовы");
  const zip = await download(page, page.locator("#batchZip"));
  const dir = info.outputPath("extract");
  await mkdir(dir, { recursive: true });
  const path = info.outputPath("images.zip");
  await writeFile(path, zip);
  execFileSync("tar", ["-xf", path, "-C", dir]);
  const names = await readdir(dir);
  expect(names.length).toBe(28);
  const rows = page.locator('#batchList li[data-state="ready"]');
  for (let i = 0; i < 28; i++) {
    // Chromium ограничивает частоту серии скачиваний.
    if (i % 8 === 7) await page.waitForTimeout(1200);
    const bytes = await download(page, rows.nth(i).locator("a"));
    expect(bytes.length).toBeLessThanOrEqual(500000);
    const title = await rows.nth(i).locator("b").innerText();
    const entry = title.replace(".png", "-копия" + (i === 1 ? " (2)" : "") + ".png");
    expect(bytes.equals(await readFile(join(dir, entry)))).toBe(true);
  }
  await page.locator("#batchPdf").click();
  await expect(page.locator("#selection-info")).toContainText("28 из 30");
  await page.locator("#send-pdf").click();
  await expect(page.locator("#build")).toBeEnabled({ timeout: 15000 });
  await page.locator("#build").click();
  expect((await download(page, page.locator("#save"))).toString("latin1")).toContain("/Count 28");
  await page.goBack();
  expect((await download(page, page.locator("#batchZip"))).equals(zip)).toBe(true);
  await page.locator("#batchRetry").click();
  await expect(page.locator("#batchZip")).toBeVisible();
  await page
    .locator('#batchList li[data-state="error"]')
    .first()
    .getByRole("button", { name: /Удалить/ })
    .click();
  await expect(page.locator("#batchSummary")).toContainText("28 из 29");
});
