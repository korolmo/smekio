import { expect, test } from "vitest";
import { formatLength, parseLength } from "../src/measure";
test("две точки: подпись 94 см", () =>
  expect(formatLength(parseLength("94", "см"))).toBe("94 см"));
test("точные единицы и длинная подпись", () => {
  expect(parseLength("940", "мм").ticks).toBe(parseLength("0,94", "м").ticks);
  expect(formatLength(parseLength("12 345,6", "мм"))).toBe("12 345,6 мм");
});
test.each(["", "-1", "0", "0,00001", "90071992547409999", "1 23"])(
  "отклоняет %s",
  (raw) => expect(() => parseLength(raw, "см")).toThrow(RangeError),
);
