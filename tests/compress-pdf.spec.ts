import { test, expect } from "./browser";
import { download, picture } from "./files";
test("повторяющиеся имена, пропуск ошибки, порядок, добавление и история", async ({
  page,
  browserName,
}) => {
  test.setTimeout(45000);
  await page.goto("/#/compress");
  const a = await picture(page, 160, 120, "transparent"),
    b = await picture(page, 120, 160, "blue");
  // В PDF уйдут JPEG. После удаления серии исходные PNG больше никому не нужны.
  const cdp = browserName === "chromium" ? await page.context().newCDPSession(page) : null;
  if (cdp) {
    await page.locator("#file").evaluate((input: HTMLInputElement) => {
      input.addEventListener(
        "change",
        () => {
          const files = Array.from(input.files!, (file) => new WeakRef(file));
          Reflect.set(window, "liveInputs", () => files.filter((ref) => ref.deref()).length);
        },
        { capture: true, once: true },
      );
    });
  }
  await page.locator("#file").setInputFiles([a, { ...a, buffer: Buffer.from("bad") }, b]);
  await page.locator("#format").selectOption("jpeg");
  await page.locator("#color").fill("#ff0000");
  await page.locator("#accept").check();
  await page.locator("#batchApply").click();
  await expect(page.locator("#batchZip")).toBeVisible();
  const open = page.getByRole("button", { name: "Собрать PDF", exact: true });
  await expect(open).toBeVisible();
  await open.click();
  await expect(page.locator("#selection-info")).toContainText("2 из 3");
  await expect(page.locator("#selection-info")).toContainText("2. кадр.png");
  await page.locator("#send-pdf").click();
  await expect(page).toHaveURL(/#\/photo-pdf$/);
  await expect(page.locator('#pages [data-state="ready"]')).toHaveCount(2);
  expect(
    await page.locator("#pages canvas").evaluateAll((els) =>
      els.map((el) => {
        const c = el as HTMLCanvasElement;
        return [...c.getContext("2d")!.getImageData(5, 5, 1, 1).data]
          .slice(0, 3)
          .map((n) => n > 200);
      }),
    ),
  ).toEqual([
    [true, false, false],
    [false, false, true],
  ]);
  await page.getByRole("button", { name: "Повернуть, страница 1" }).click();
  await page.locator("#build").click();
  const pdf = await download(page, page.locator("#save"));
  await page.goBack();
  await page.locator('[aria-label^="В PDF"]').first().uncheck();
  await open.click();
  await page.locator("#send-pdf").click();
  await expect(page.getByRole("button", { name: /Добавить в конец/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goForward();
  expect((await download(page, page.locator("#save"))).equals(pdf)).toBe(true);
  await page.goBack();
  await open.click();
  await page.locator("#send-pdf").click();
  await page.getByRole("button", { name: /Добавить в конец/ }).click();
  await expect(page.locator("#count")).toHaveText("3 страницы");
  await expect(page.locator("#save")).toBeHidden();
  await expect(page.locator('#pages [data-state="ready"]')).toHaveCount(3);
  await page.goBack();
  if (cdp) expect(await page.evaluate(() => Reflect.get(window, "liveInputs")())).toBe(3);
  await page.locator("#batchClear").click();
  if (cdp) {
    await expect.poll(async () => {
      await cdp.send("HeapProfiler.collectGarbage");
      return page.evaluate(() => Reflect.get(window, "liveInputs")());
    }).toBe(0);
  }
  await page.goForward();
  await expect(page.locator("#count")).toHaveText("3 страницы");
  await page.locator("#build").click();
  expect((await download(page, page.locator("#save"))).toString("latin1")).toContain("/Count 3");
});
