import { test, expect, type Page } from "./browser";

async function openPhoto(page: Page) {
  await page.goto("/#/measure");
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 382;
    return canvas.toDataURL().split(",")[1];
  });
  await page.locator("#file").setInputFiles({
    name: "test.png", mimeType: "image/png", buffer: Buffer.from(png, "base64"),
  });
  await expect(page.locator("#resolution")).toHaveText("512 × 382 px");
}

async function add(page: Page, length: string) {
  await page.locator("#keyboard-add").press("Enter");
  await expect(page.locator("#value")).toBeFocused();
  await page.keyboard.type(length);
  await page.keyboard.press("Enter");
}

test("фокус остаётся на выбранной подписи при работе с клавиатуры", async ({ page }) => {
  await openPhoto(page);
  await add(page, "94");
  const mark = page.getByRole("button", { name: "94 см" });
  await mark.press("Enter");
  await expect(mark).toBeFocused({timeout: 1000});
  await page.keyboard.press("Tab");
  await expect(page.locator("#end-a")).toBeFocused();
  await page.keyboard.press("Shift+ArrowRight");
  await page.locator("#undo").click();
  await expect(mark).toBeVisible();
  await expect(page.locator("#redo")).toBeEnabled();
});

test("две добавленные с клавиатуры подписи видны в готовом PNG", async ({ page }) => {
  await openPhoto(page);
  await add(page, "94");
  await add(page, "150");
  await page.locator("#save").click();
  await page.locator("#format").selectOption("image/png");
  await expect(page.locator("#download")).toBeEnabled();
  const rows = await page.locator("#export-image").evaluate((image: HTMLImageElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    // У тёмной подложки подписи есть высота, у тонкой линии её нет.
    let bands = 0, consecutive = 0;
    for (let y = 0; y < canvas.height; y++) {
      let dark = 0;
      for (let x = 0; x < canvas.width; x++) {
        const i = (y * canvas.width + x) * 4;
        if (pixels[i] < 60 && pixels[i + 3] > 220) dark++;
      }
      consecutive = dark > 20 ? consecutive + 1 : 0;
      if (consecutive === 10) bands++;
    }
    return bands;
  });
  expect(rows).toBeGreaterThanOrEqual(2);
});

test("выбор формата доступен касанием на планшете", async ({ page }) => {
  await page.setViewportSize({width: 768, height: 1024});
  await openPhoto(page);
  await page.locator("#save").click();
  await expect(page.locator("#preview")).toBeVisible();
  const box = (await page.getByLabel("Формат").boundingBox())!;
  await expect(page.locator("#export-status")).toContainText("512 × 382", {timeout: 15000});
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
});

test("на телефоне подсказка о глубине идёт под полем до высоты", async ({ page }) => {
  await page.setViewportSize({width: 320, height: 568});
  await openPhoto(page);
  await page.locator("#save").click();
  await page.locator("#check-furniture").click();
  const depth = page.locator("#room-1");
  const hint = page.getByText("Измерьте от задней стенки до переднего края");
  await depth.fill("45,5");
  await expect(page.locator("#depth-example")).toBeHidden();
  await expect(page.locator("#depth-warning")).toBeHidden();
  await expect(hint).toBeVisible();
  const y = (await hint.boundingBox())!.y;
  expect(y).toBeGreaterThan((await depth.boundingBox())!.y);
  expect(y).toBeLessThan((await page.locator("#axis-2").boundingBox())!.y);
  await depth.clear();
  await expect(page.locator("#depth-example")).toBeVisible();
  await expect(page.locator("#depth-warning")).toBeVisible();
});

test("на 320 px названия основных действий не разрываются посреди слова", async ({page}) => {
  await page.setViewportSize({width:320,height:568});
  await openPhoto(page);
  const lines = (id: string) => page.locator(id).evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getClientRects().length;
  });
  expect.soft(await lines("#save")).toBe(1);
  await page.locator("#save").click();
  await expect(page.locator("#export-image")).toBeVisible();
  for (const id of ["#share","#download"]) expect.soft(await lines(id)).toBe(1);
  await expect(page.locator("#preview")).toHaveJSProperty("scrollLeft",0);
  expect(await page.locator("#preview").evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
});
