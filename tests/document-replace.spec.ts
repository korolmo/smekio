import { test, expect } from "./browser";
import { documentFile, download } from "./files";

test.beforeEach(async ({ page }) => {
  await page.goto("/#/pdf-split");
  await page.locator("#file").setInputFiles(await documentFile("first.pdf", [200, 300, 400]));
  await page.locator("#ranges").fill("3, 1");
  await page.locator("#mode").selectOption("pages");
  await page.locator("#build").click();
  await expect(page.locator("#save")).toBeVisible();
});

test("во время замены нельзя скачать прежний ZIP, отмена возвращает файл и фокус", async ({ page }) => {
  const save = page.locator("#save");
  const original = await download(page, save);
  const worker = /\/worker-[\w-]+\.js$/;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.context().route(worker, async route => {
    await gate;
    await route.continue().catch(() => {});
  });
  try {
    await page.locator("#file").setInputFiles(await documentFile("second.pdf", [500]));
    const cancel = page.locator("#cancel");
    await expect(cancel).toBeVisible();
    await expect(save).toBeHidden();
    await expect(save).not.toHaveAttribute("href");
    await cancel.press("Enter");
    await expect(save).toBeFocused();
    await expect(page.locator("#ranges")).toHaveValue("3, 1");
    expect((await download(page, save)).equals(original)).toBe(true);
  } finally {
    release();
    await page.context().unroute(worker);
  }
});

test("повреждённая замена сохраняет ZIP, проверенная замена убирает его", async ({ page }) => {
  const save = page.locator("#save"), file = page.locator("#file");
  const original = await download(page, save);
  await file.setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("bad") });
  await expect(page.getByRole("alert")).toContainText("Не удалось прочитать PDF");
  await expect(page.locator("#documents li")).toContainText("first.pdf");
  expect((await download(page, save)).equals(original)).toBe(true);
  await file.setInputFiles(await documentFile("second.pdf", [500]));
  await expect(page.locator("#documents li")).toContainText("second.pdf");
  await expect(page.locator("#ranges")).toHaveValue("1");
  await expect(save).toBeHidden();
  await expect(save).not.toHaveAttribute("href");
  await expect(page.locator("#build")).toBeEnabled();
});
