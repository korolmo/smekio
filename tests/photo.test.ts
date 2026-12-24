import { test, expect } from "vitest";
import {
  checkSize,
  targetSize,
  inspectPhoto,
  openPhoto,
  MAX_BYTES,
} from "../src/photo";
test("копия 4 Мп", () => expect(targetSize(4000, 3000)).toEqual([2309, 1732]));
test("лимиты", () => {
  expect(() => checkSize(4000, 4000)).not.toThrow();
  expect(() => checkSize(8192, 1)).not.toThrow();
  for (const [w, h] of [
    [8193, 1],
    [4001, 4000],
    [8000, 6000],
  ])
    expect(() => checkSize(w, h)).toThrow();
  expect(() => inspectPhoto(new ArrayBuffer(24))).toThrow();
});
test("ограничение байтов до декодирования", async () => {
  const file = new File([new Uint8Array(MAX_BYTES + 1)], "large.jpg");
  await expect(openPhoto(file)).rejects.toThrow("20 МиБ");
});
test("неполный JPEG и анимированный PNG не декодируются", () => {
  const jpeg = new Uint8Array(24);
  jpeg.set([0xff, 0xd8, 0xff, 0xc0, 0, 50]);
  expect(() => inspectPhoto(jpeg.buffer)).toThrow();
  const p = new DataView(new ArrayBuffer(48));
  p.setUint32(0, 0x89504e47);
  p.setUint32(4, 0x0d0a1a0a);
  p.setUint32(8, 13);
  p.setUint32(12, 0x49484452);
  p.setUint32(16, 100);
  p.setUint32(20, 100);
  p.setUint32(33, 8);
  p.setUint32(37, 0x6163544c);
  expect(() => inspectPhoto(p.buffer)).toThrow();
});
