import { test } from "vitest";
import assert from "node:assert/strict";
import { inspectImage } from "../src/media/inspect";
const inspect = (data: ArrayBuffer) => inspectImage(new Blob([data]));
function png(w: number, h: number, animation = false) {
  const buf = Buffer.alloc(64);
  Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").copy(buf);
  buf.writeUInt32BE(w, 16);
  buf.writeUInt32BE(h, 20);
  buf.write(animation ? "acTL" : "IDAT", 37);
  return new Uint8Array(buf).buffer;
}
test("reject oversized or animated input before decode", async () => {
  assert.equal((await inspect(png(4000, 4000))).w, 4000);
  assert.equal((await inspect(png(8192, 1))).h, 1);
  for (const data of [png(4001, 4000), png(8193, 1), png(0, 20)])
    await assert.rejects(() => inspect(data), /16 Мп/);
  await assert.rejects(() => inspect(png(1, 1, true)), /нимац/);
  await assert.rejects(() => inspect(new ArrayBuffer(4)), /JPG/);
});
test("animated WebP and truncated JPEG", async () => {
  const webp = Buffer.alloc(36);
  webp.write("RIFF");
  webp.writeUInt32LE(28, 4);
  webp.write("WEBPVP8X", 8);
  webp.writeUInt32LE(10, 16);
  webp[20] = 2;
  await assert.rejects(() => inspect(new Uint8Array(webp).buffer), /нимац/);
  await assert.rejects(
    () => inspect(Uint8Array.from([255, 216, 255, 225, 255, 255]).buffer),
    /JPG/,
  );
});
