import { expect, test } from "vitest";
import { selectPages, textFromItems } from "../src/tools/ocr/text";

test("page selection validates and keeps requested order without duplicate pages", () => {
  expect(selectPages("3, 1-2, 2", 4)).toEqual([3, 1, 2]);
  expect(() => selectPages("1-50", 50)).toThrow();
  expect(() => selectPages("0", 2)).toThrow();
});
test("PDF content maintains lines and spaces", () => {
  expect(textFromItems([{str:"First",hasEOL:false},{str:" line",hasEOL:true},{str:"Second line",hasEOL:false}])).toBe("First line\nSecond line");
});

test("rotated PDF words use the writing direction to detect gaps and line breaks", () => {
  const word = (str: string, x: number, y: number, width: number) =>
    ({ str, width, hasEOL: false, transform: [0, 12, -12, 0, x, y] });
  expect(textFromItems([
    word("Номер", 220, 30, 42), word("48275", 220, 78, 40),
    word("Order", 244, 30, 40), word(" ", 244, 70, 5), word("ID", 244, 75, 12),
  ])).toBe("Номер 48275\nOrder ID");
});
