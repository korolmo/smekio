import { test, expect } from "./browser";
import { documentFile, picture, download } from "./files";
test("10 кругов, одна вставка и освобождение ресурсов", async ({ page }) => {
  test.setTimeout(90000);
  await page.addInitScript(() => {
    const urls = new Set<string>(),
      bitmaps = new Set<ImageBitmap>();
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL),
      decode = window.createImageBitmap.bind(window);
    URL.createObjectURL = (b) => {
      const u = create(b);
      urls.add(u);
      return u;
    };
    URL.revokeObjectURL = (u) => {
      urls.delete(u);
      revoke(u);
    };
    window.createImageBitmap = (async (...args: Parameters<typeof createImageBitmap>) => {
      const b = await decode(...args);
      bitmaps.add(b);
      const close = b.close.bind(b);
      b.close = () => {
        bitmaps.delete(b);
        close();
      };
      return b;
    }) as typeof createImageBitmap;
    Reflect.set(window, "resources", () => [urls.size, bitmaps.size]);
  });
  await page.goto("/#/compress");
  const img = await picture(page);
  await page.locator("#file").setInputFiles(img);
  await page.locator("#apply").click();
  await page.locator("#continue").click();
  await expect(page.locator("#resolution")).toHaveText("300 × 200 px");
  for (let i = 0; i < 10; i++) {
    // Mix browser Back with catalog links to stay below WebKit's 100 pushState calls in 10 s.
    await page.locator('header a[href="#/tools"]').click();
    if (i === 0) await page.getByRole("button", { name: "Все 13 инструментов" }).click();
    for (const id of ["photo-pdf", "measure", "resize", "hide", "compress"]) {
      await page.locator('article a[href="#/' + id + '"]').click();
      await expect(page.locator("#file")).toBeAttached();
      if (id !== "compress") await page.goBack();
    }
  }
  await page.locator('header a[href="#/tools"]').click();
  await page.locator('article a[href="#/photo-pdf"]').click();
  await expect(page.locator("#choose")).toBeVisible();
  await page.evaluate(
    (bytes) => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(bytes)], "one.png", { type: "image/png" }));
      const e = new Event("paste", { bubbles: true });
      Object.defineProperty(e, "clipboardData", { value: data });
      document.dispatchEvent(e);
    },
    [...img.buffer],
  );
  await expect(page.locator("#pages li")).toHaveCount(1);
  await page.locator("#build").click();
  await download(page, page.locator("#save"));
  page.once("dialog", (d) => d.accept());
  await page.locator("#clear-session").click();
  await expect(page.locator("#choose")).toBeVisible();
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "resources")())).toEqual([0, 0]);
  await page.goBack();
  await page.goBack();
  await expect(page.locator("#choose")).toBeVisible();
  await expect(page.locator("#save")).toBeHidden();
  await page.reload();
  await expect(page.locator("#choose")).toBeVisible();
});
for (const [width, height] of [
  [320, 568],
  [390, 844],
  [768, 1024],
  [1440, 900],
]) {
  test("переходы, тема, клавиатура и ширина " + width, async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
    await page.goto("/");
    await page.locator("summary").press("Enter");
    await page.locator("#fox").uncheck();
    await page.keyboard.press("Escape");
    async function check() {
      const layout = await page.evaluate(() => {
        const bad = [...document.querySelectorAll("button,a,summary,select")]
          .filter((b) => {
            const { width: w, height: h } = b.getBoundingClientRect();
            return w && h && (w < 43.9 || h < 43.9);
          })
          .map((b) => b.id || b.textContent?.trim());
        return { bad, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
      });
      expect(layout).toEqual({ bad: [], overflow: false });
    }
    await check();
    await page.getByRole("button", { name: "Все 13 инструментов" }).click();
    await check();
    for (const id of ["compress", "photo-pdf", "measure", "resize", "hide", "pdf-compress"]) {
      await page.locator('article a[href="#/' + id + '"]').press("Enter");
      await expect(page.locator("h1:visible")).toBeFocused();
      await check();
      await page.locator("#file").setInputFiles(id === "pdf-compress" ? await documentFile("text.pdf", [200]) : await picture(page));
      if (id === "compress") {
        await page.locator("#apply").click();
        await expect(page.locator("#continue")).toBeVisible();
      }
      if (id === "photo-pdf") {
        await page.locator("#build").click();
        await expect(page.locator("#save")).toBeVisible();
      }
      if (id === "pdf-compress") {
        await page.locator("#build").click();
        await expect(page.locator("#save")).toBeVisible();
      }
      if (id === "measure") await expect(page.locator("#photo")).toBeVisible();
      if (id === "hide") {
        const area = page.getByRole("application");
        for (const key of ["Home", "Enter", "End", "Enter"]) await area.press(key);
        await page.locator("#apply").press("Enter");
        await expect(page.locator("#save")).toBeVisible();
      }
      if (id === "resize") {
        await page.locator("#width").fill("120");
        await page.locator("#apply").press("Enter");
        await expect(page.locator("#save")).toBeVisible();
      }
      await check();
      await page.getByRole("link", { name: "Все инструменты", exact: true }).press("Enter");
      await expect(page.locator(".fox")).toBeHidden();
    }
  });
}
