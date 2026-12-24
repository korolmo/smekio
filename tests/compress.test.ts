import { test, expect } from "vitest";
import { Codec } from "../src/tools/compress/codec";
test("проверяем байты до округления", () => {
  expect(Codec.fits(new Blob([new Uint8Array(500000)]), 500000)).toBe(true);
  expect(Codec.fits(new Blob([new Uint8Array(500001)]), 500000)).toBe(false);
});
