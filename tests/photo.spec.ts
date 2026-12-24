import { test, expect } from "./browser";

test("новый выбор ждёт освобождения старого bitmap и начинает новый сеанс", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const decode = window.createImageBitmap.bind(window);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const state = { waiting: false, closed: false, release };
    Object.defineProperty(window, "testDecode", { value: state });
    window.createImageBitmap = (async (
      source: ImageBitmapSource,
      ...options: unknown[]
    ) => {
      const bitmap = await (
        decode as (...args: unknown[]) => Promise<ImageBitmap>
      )(source, ...options);
      if (source instanceof File && source.name === "slow.png") {
        state.waiting = true;
        await gate;
        const close = bitmap.close.bind(bitmap);
        bitmap.close = () => {
          state.closed = true;
          close();
        };
      }
      return bitmap;
    }) as typeof createImageBitmap;
  });
  await page.goto("/#/measure");
  const png = async (width: number) =>
    Buffer.from(
      await page.evaluate((w) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = 100;
        return [
          ...Uint8Array.from(
            atob(c.toDataURL("image/png").split(",")[1]),
            (ch) => ch.charCodeAt(0),
          ),
        ];
      }, width),
    );
  await page
    .locator("#file")
    .setInputFiles({
      name: "slow.png",
      mimeType: "image/png",
      buffer: await png(110),
    });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { testDecode: { waiting: boolean } }).testDecode
            .waiting,
      ),
    )
    .toBe(true);
  await page
    .locator("#file")
    .setInputFiles({
      name: "latest.png",
      mimeType: "image/png",
      buffer: await png(130),
    });
  await page.evaluate(() =>
    (
      window as unknown as { testDecode: { release: () => void } }
    ).testDecode.release(),
  );
  await expect(page.locator("#resolution")).toHaveText("130 × 100 px");
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { testDecode: { closed: boolean } }).testDecode
          .closed,
    ),
  ).toBe(true);
});

const expected = [
  [],
  [0, 1, 2, 3],
  [1, 0, 3, 2],
  [3, 2, 1, 0],
  [2, 3, 0, 1],
  [0, 2, 1, 3],
  [2, 0, 3, 1],
  [3, 1, 2, 0],
  [1, 3, 0, 2],
];
function orient(jpeg: Buffer, orientation: number): Buffer {
  const exif = Buffer.alloc(36);
  exif.writeUInt16BE(0xffe1, 0);
  exif.writeUInt16BE(34, 2);
  exif.write("Exif\0\0", 4, "ascii");
  exif.write("II", 10, "ascii");
  exif.writeUInt16LE(42, 12);
  exif.writeUInt32LE(8, 14);
  exif.writeUInt16LE(1, 18);
  exif.writeUInt16LE(0x112, 20);
  exif.writeUInt16LE(3, 22);
  exif.writeUInt32LE(1, 24);
  exif.writeUInt16LE(orientation, 28);
  return Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]);
}
test("JPEG EXIF 1–8: все углы и пропорции без повторного поворота", async ({
  page,
}) => {
  await page.goto("/#/measure");
  const bytes = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 120;
    c.height = 80;
    const ctx = c.getContext("2d")!;
    ["#f00000", "#00f000", "#0000f0", "#f0f000"].forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect((i % 2) * 60, Math.floor(i / 2) * 40, 60, 40);
    });
    return [
      ...Uint8Array.from(
        atob(c.toDataURL("image/jpeg", 1).split(",")[1]),
        (s) => s.charCodeAt(0),
      ),
    ];
  });
  for (let o = 1; o <= 8; o++) {
    await page.locator("#file").setInputFiles({
      name: `orientation-${o}.jpg`,
      mimeType: "image/jpeg",
      buffer: orient(Buffer.from(bytes), o),
    });
    await expect(page.locator("#resolution")).toHaveText(
      o >= 5 ? "80 × 120 px" : "120 × 80 px",
    );
    await expect
      .poll(async () =>
        page.locator("#photo").evaluate((element, vertical) => {
          const c = element as HTMLCanvasElement,
            ctx = c.getContext("2d")!,
            w = vertical ? 80 : 120,
            h = vertical ? 120 : 80,
            s = Math.min(c.width / w, c.height / h),
            ox = (c.width - w * s) / 2,
            oy = (c.height - h * s) / 2;
          return [
            [0.25, 0.25],
            [0.75, 0.25],
            [0.25, 0.75],
            [0.75, 0.75],
          ].map(([u, v]) => {
            const [r, g, b] = ctx.getImageData(
              Math.floor(ox + u * w * s),
              Math.floor(oy + v * h * s),
              1,
              1,
            ).data;
            return r > 150 && g > 150
              ? 3
              : r > 150
                ? 0
                : g > 150
                  ? 1
                  : b > 150
                    ? 2
                    : -1;
          });
        }, o >= 5),
      )
      .toEqual(expected[o]);
    await page.locator('#save').click();
    await page.locator('#format').selectOption('image/png');
    await expect(page.locator('#download')).toBeEnabled();
    const exported = await page.locator('#export-image').evaluate((element) => {
      const image = element as HTMLImageElement;
      const c = document.createElement('canvas');
      c.width = image.naturalWidth; c.height = image.naturalHeight;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return { size: [c.width,c.height], corners: [[.25,.25],[.75,.25],[.25,.75],[.75,.75]].map(([u,v])=>{
        const [r,g,b] = ctx.getImageData(Math.floor(u*c.width), Math.floor(v*c.height),1,1).data;
        return r>150 && g>150 ? 3 : r>150 ? 0 : g>150 ? 1 : b>150 ? 2 : -1;
      }) };
    });
    expect(exported.size).toEqual(o>=5 ? [80,120] : [120,80]);
    expect(exported.corners).toEqual(expected[o]);
    await page.locator('#back').click();
  }
});


import {picture} from "./files";
test("отказ от замены сохраняет первый неподтверждённый замер", async({page})=>{
 await page.goto("/#/measure");
 const file=page.locator("#file");
 await file.setInputFiles(await picture(page));
 await page.locator("#keyboard-add").click();
 await page.locator("#value").fill("94");
 let prompts=0;
 page.on("dialog", async d=>{if(++prompts===1)await d.dismiss();else await d.accept()});
 const next=await picture(page,320);
 await file.setInputFiles(next);
 await expect.poll(()=>prompts).toBe(1);
 await expect(page.locator("#value")).toHaveValue("94");
 await expect(page.locator("#resolution")).toHaveText("300 × 200 px");
 await page.getByRole("button",{name:"Готово"}).click();
 await expect(page.locator("#marks")).toHaveText("94 см");
 await page.locator("#undo").click();
 await file.setInputFiles(next);
 await expect(page.locator("#resolution")).toHaveText("320 × 200 px");
 expect(prompts).toBe(2);
 await expect(page.locator("#redo")).toBeDisabled();
});

for(const clear of [false,true]) test("поздний декодер при "+(clear?"очистке":"уходе"),async({page})=>{
  await page.addInitScript(() => {
    const decode = window.createImageBitmap.bind(window);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const state = { waiting: false, closed: false, release };
    Object.defineProperty(window, "testDecode", { value: state });
    window.createImageBitmap = (async (
      source: ImageBitmapSource,
      ...options: unknown[]
    ) => {
      const bitmap = await (
        decode as (...args: unknown[]) => Promise<ImageBitmap>
      )(source, ...options);
      if (source instanceof File && source.name === "slow.png") {
        state.waiting = true;
        await gate;
        const close = bitmap.close.bind(bitmap);
        bitmap.close = () => {
          state.closed = true;
          close();
        };
      }
      return bitmap;
    }) as typeof createImageBitmap;
  });
  await page.goto("/#/measure");

 await page.locator("#file").setInputFiles(await picture(page));
 await expect(page.locator("#resolution")).toHaveText("300 × 200 px");
 if(clear){
   page.once("dialog",d=>d.dismiss());await page.locator("#clear-session").click();
   await expect(page.locator("#resolution")).toHaveText("300 × 200 px");
 }
 await page.locator("#file").setInputFiles(await picture(page,320,200,"blue","slow.png"));
 await page.waitForFunction(()=>Reflect.get(window,"testDecode").waiting);
 if(clear){page.once("dialog",d=>d.accept());await page.locator("#clear-session").click()}
 else await page.locator('header a[href="#/tools"]').click();
 await page.evaluate(()=>Reflect.get(window,"testDecode").release());
 await page.waitForFunction(()=>Reflect.get(window,"testDecode").closed);
 if(clear){await expect(page.locator("#start")).toBeVisible()}
 else{await page.goBack();await expect(page.locator("#resolution")).toHaveText("300 × 200 px")}
});
