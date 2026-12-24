import { test, expect, type Page } from "./browser";

async function setup(page: Page) {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/#/measure");
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 382;
    return [
      ...Uint8Array.from(atob(c.toDataURL("image/png").split(",")[1]), (ch) =>
        ch.charCodeAt(0),
      ),
    ];
  });
  await page
    .locator("#file")
    .setInputFiles({
      name: "photo.png",
      mimeType: "image/png",
      buffer: Buffer.from(png),
    });
  await page.locator("#keyboard-add").click();
  await page.locator("#value").fill("94");
  await page.locator("#value").press("Enter");
  const box = (await page.locator("#photo").boundingBox())!,
    s = Math.min(box.width / 512, box.height / 382);
  return {
    x: Math.round(box.x + (box.width - 512 * s) / 2 + 0.25 * 512 * s),
    y: Math.round(box.y + (box.height - 382 * s) / 2 + 0.45 * 382 * s),
  };
}
test("потеря захвата не подтверждает перемещение", async ({ page }) => {
  const { x, y } = await setup(page);
  await page
    .locator("#photo")
    .evaluate((element) =>
      element.addEventListener(
        "pointerdown",
        (event) =>
          element.setAttribute(
            "data-pointer",
            String((event as PointerEvent).pointerId),
          ),
        { once: true },
      ),
    );
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 50, y + 25, { steps: 4 });
  await page
    .locator("#photo")
    .evaluate((element) =>
      element.releasePointerCapture(
        Number(element.getAttribute("data-pointer")),
      ),
    );
  await page.mouse.move(x + 55, y + 25);
  await page.mouse.up();
  await page.locator("#undo").click();
  await expect(page.getByRole("listitem")).toHaveCount(0);
});
test("два указателя отменяют незавершённое перемещение", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Мультикасание через Chrome DevTools Protocol",
  );
  const { x, y } = await setup(page),
    cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 2,
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y, id: 1 }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: x + 35, y: y + 15, id: 1 }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: x + 35, y: y + 15, id: 1 },
      { x: x + 130, y: y + 30, id: 2 },
    ],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { x: x + 25, y: y + 15, id: 1 },
      { x: x + 150, y: y + 30, id: 2 },
    ],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.locator("#undo").click();
  await expect(page.getByRole("listitem")).toHaveCount(0);
});
