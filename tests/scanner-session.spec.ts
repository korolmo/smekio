import { test, expect } from "./browser";
import { picture } from "./files";

for (const replace of [false, true]) test(replace
  ? "новый файл во время восстановления заменяет предыдущий кадр"
  : "отмена восстановления не даёт выровнять пустой кадр, повтор сохраняет углы", async ({ page }) => {
  await page.goto("/#/scanner");
  await page.locator("#file").setInputFiles(await picture(page, 400, 300, "white"));
  const corner = page.locator(".corner").first();
  await expect(corner).toBeVisible();
  await corner.press("Shift+ArrowRight");
  await expect(corner).toHaveAccessibleName(/10, 0/);
  await page.getByRole("link", {name: "Все инструменты"}).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Что хотите сделать?");
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = (async (...args: Parameters<typeof createImageBitmap>) => {
      window.createImageBitmap = decode;
      await new Promise<void>(resolve => Reflect.set(window, "resumeDecode", resolve));
      return decode(...args);
    }) as typeof createImageBitmap;
  });
  await page.goBack();
  await page.waitForFunction(() => Reflect.has(window, "resumeDecode"));
  if (replace) {
    await page.locator("#file").setInputFiles(await picture(page, 160, 100, "blue"));
    await page.evaluate(() => Reflect.get(window, "resumeDecode")());
    await expect(page.locator(".corner").last()).toHaveAccessibleName(/0, 99/);
    await expect(corner).toHaveAccessibleName(/0, 0/);
    return;
  }
  await page.locator("#stop").click();
  await page.evaluate(() => Reflect.get(window, "resumeDecode")());
  await expect(page.locator("#rectify")).toBeHidden();
  await page.getByRole("button", {name:"Восстановить снимок"}).click();
  await expect(corner).toHaveAccessibleName(/10, 0/);
  await page.locator("#rectify").click();
  await expect(page.locator("#result")).toBeVisible();
});

test("запоздалый доступ к камере после отмены сохраняет скан и останавливает поток", async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {value: {
      getUserMedia: () => new Promise(resolve => {
        Reflect.set(window, "allowCamera", () => resolve({
          getTracks: () => [{ stop: () => Reflect.set(window, "stopped", true) }],
        }));
      }),
    }});
  });
  await page.goto("/#/scanner");
  await page.locator("#file").setInputFiles(await picture(page, 200, 160, "transparent"));
  await expect(page.locator("#alpha")).toBeVisible();
  await page.locator("#rectify").click();
  await expect(page.locator("#result")).toBeVisible();
  await page.locator("#camera").click();
  await page.locator("#stop").click();
  await page.evaluate(() => Reflect.get(window, "allowCamera")());
  await page.waitForFunction(() => Reflect.get(window, "stopped"));
  await expect(page.locator("#result")).toBeVisible();
  await page.locator("#remove").click();
  await expect(page.locator("#drop")).toBeVisible();
  await page.reload();
  await expect(page.locator("#drop")).toBeVisible();
});

test("сканер просит детальный кадр с задней камеры без обязательного разрешения и звука", async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {value: {
      getUserMedia: async (constraints: MediaStreamConstraints) => {
        Reflect.set(window, "requested", constraints);
        throw new DOMException("Нет камеры", "NotFoundError");
      },
    }});
  });
  await page.goto("/#/scanner");
  await page.locator("#camera").click();
  await expect(page.locator("#error")).toContainText("недоступна");
  const request = await page.evaluate(() => Reflect.get(window, "requested"));
  expect(request.audio).toBe(false);
  expect(request.video.facingMode).toEqual({ ideal: "environment" });
  expect(request.video.width?.ideal).toBeGreaterThanOrEqual(1920);
  expect(request.video.width.exact).toBeUndefined();
  await expect(page.locator("#choose")).toBeEnabled();
});

test.describe("сенсорный сканер", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("перетаскивание угла пальцем и сравнение без накопления эффекта", async ({page, browserName}) => {
    test.skip(browserName !== "chromium", "Эмуляция движения пальца через CDP");
    await page.goto("/#/scanner");
    await page.locator("#file").setInputFiles(await picture(page, 600, 800, "#cacaca"));
    const corner = page.locator(".corner").first();
    await expect(corner).toHaveAccessibleName(/0, 0/);
    const box = (await corner.boundingBox())!;
    const touch = await page.context().newCDPSession(page);
    const point = (delta: number) => [{x: box.x + 22 + delta, y: box.y + 22 + delta}];
    await touch.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: point(0)});
    // Один скачок на 35 px Chromium может принять за взмах и поглотить следующий тап.
    for (let delta = 1; delta <= 35; delta += 2)
      await touch.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: point(delta)});
    await touch.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
    await expect(corner).toHaveAccessibleName(/[1-9]\d*, [1-9]\d*/);
    await page.locator("#rectify").scrollIntoViewIfNeeded();
    await expect(page.locator("#rectify")).toBeInViewport({ratio: 1});
    await page.locator("#rectify").tap();
    await expect(page.locator("#enhance")).toBeVisible();
    const getValue = () => page.locator("#result").evaluate((c: HTMLCanvasElement) =>
      c.getContext("2d")!.getImageData(5, 5, 1, 1).data[0]);
    await page.locator("#enhance").tap();
    const enhanced = await getValue();
    expect(enhanced).toBeGreaterThan(202);
    await page.locator("#color").tap();
    expect(await getValue()).toBe(202);
    await page.locator("#enhance").tap();
    expect(await getValue()).toBe(enhanced);
  });
});

test("сканер читает начало простого PNG один раз и декодирует один раз", async ({ page }) => {
  await page.goto("/#/scanner");
  const file = await picture(page, 200, 160, "white");
  await page.evaluate(() => {
    const slice = Blob.prototype.slice;
    const decode = window.createImageBitmap;
    const counts = { headers: 0, decodes: 0 };
    Reflect.set(window, "frameCounts", counts);
    Blob.prototype.slice = function (start, ...rest) {
      if (this instanceof File && this.name === "кадр.png" && start === 0) counts.headers++;
      return slice.call(this, start, ...rest);
    };
    window.createImageBitmap = ((...args: Parameters<typeof createImageBitmap>) => {
      counts.decodes++;
      return Reflect.apply(decode, window, args);
    }) as typeof createImageBitmap;
  });
  await page.locator("#file").setInputFiles(file);
  await expect(page.locator(".corner").first()).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, "frameCounts"))).toEqual({ headers: 1, decodes: 1 });
});
