import { test, expect } from "vitest";
import { checkZip32, unique } from "../src/tools/compress/zip";
test("ZIP32 учитывает каталог и длину имени", () => {
  expect(() => checkZip32(1, 0xffffffff - 22, 1)).toThrow();
  expect(() => checkZip32(65536, 0, 0)).toThrow();
  expect(() => checkZip32(65535, 0xffffffff - 22, 0)).not.toThrow();
  const used = new Set<string>();
  unique("é.png", used);
  expect(unique("E\u0301.PNG", used)).toBe("E\u0301 (2).PNG");
});
