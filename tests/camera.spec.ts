import { test, expect } from "./browser";

test("поздний ответ камеры освобождает дорожку после нового выбора", async ({
  page,
}) => {
  await page.addInitScript(() => {
    let resolveStream: (stream: MediaStream) => void;
    const pending = new Promise<MediaStream>((resolve) => {
      resolveStream = resolve;
    });
    const state = {
      stopped: 0,
      release: () =>
        resolveStream({
          getTracks: () => [{ stop: () => state.stopped++ }],
        } as unknown as MediaStream),
    };
    Object.defineProperty(window, "testCamera", { value: state });
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: () => pending },
    });
  });
  await page.goto("/#/measure");
  await page.locator("#camera").click();
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 100;
    c.height = 100;
    return [
      ...Uint8Array.from(atob(c.toDataURL("image/png").split(",")[1]), (ch) =>
        ch.charCodeAt(0),
      ),
    ];
  });
  await page.locator("#file").setInputFiles({
    name: "new.png",
    mimeType: "image/png",
    buffer: Buffer.from(png),
  });
  await expect(page.locator("#resolution")).toHaveText("100 × 100 px");
  await page.evaluate(() => {
    (
      window as unknown as { testCamera: { release: () => void } }
    ).testCamera.release();
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { testCamera: { stopped: number } }).testCamera
            .stopped,
      ),
    )
    .toBe(1);
});
test("снимок имитируемой камеры и остановка потока", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Имитация видеопотока проверяется в Chromium",
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          const source = document.createElement("canvas");
          source.width = 160;
          source.height = 120;
          const ctx = source.getContext("2d")!;
          ctx.fillStyle = "#6489a0";
          ctx.fillRect(0, 0, 160, 120);
          const stream = source.captureStream(10);
          Object.defineProperty(window, "testStream", { value: stream });
          setTimeout(() => ctx.fillRect(0, 0, 160, 120), 100);
          return stream;
        },
      },
    });
  });
  await page.goto("/#/measure");
  await page.locator("#camera").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator("video")
        .evaluate((video) => (video as HTMLVideoElement).videoWidth),
    )
    .toBe(160);
  await page.getByRole("button", { name: "Снять фото" }).click();
  await expect(page.locator("#resolution")).toHaveText("160 × 120 px");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as unknown as { testStream: MediaStream }
          ).testStream.getTracks()[0].readyState,
      ),
    )
    .toBe("ended");
});

test("поздний ответ камеры освобождает дорожку при уходе в каталог", async ({
  page,
}) => {
  await page.addInitScript(() => {
    let resolveStream: (stream: MediaStream) => void;
    const pending = new Promise<MediaStream>((resolve) => {
      resolveStream = resolve;
    });
    const state = {
      stopped: 0,
      release: () =>
        resolveStream({
          getTracks: () => [{ stop: () => state.stopped++ }],
        } as unknown as MediaStream),
    };
    Object.defineProperty(window, "testCamera", { value: state });
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: () => pending },
    });
  });
  await page.goto("/#/measure");
  await page.locator("#camera").click();
  await page.locator('a[href="#/tools"]').click();
  await expect(page.locator('h1:visible')).toHaveText('Что хотите сделать?');
  await page.evaluate(() => {
    (
      window as unknown as { testCamera: { release: () => void } }
    ).testCamera.release();
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { testCamera: { stopped: number } }).testCamera
            .stopped,
      ),
    )
    .toBe(1);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});
