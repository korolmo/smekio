import { test, expect } from "vitest";
import { parseRanges } from "../src/tools/document-pdf/ranges";

test("ordered individual pages and inclusive ranges", () => {
  expect(parseRanges("5, 1–3, 4", 6)).toEqual([[5], [1, 2, 3], [4]]);
  expect(parseRanges("2 - 2", 4)).toEqual([[2]]);
});

test("invalid and out-of-document ranges are refused", () => {
  for (const value of ["", "0", "1.5", "1,", "5-2", "1-7", "1-999999999", "2/3"])
    expect(() => parseRanges(value, 6)).toThrow(/страниц/);
});
