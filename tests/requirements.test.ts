import { test, expect } from "vitest";
import { parseRequirements } from "../src/tools/requirements/conditions";

const expected = { kind: "jpeg", w: 800, h: 600, kb: 300 };
test("однозначные требования разбираются независимо от порядка, разделителей и единиц", () => {
  for (const text of [
    "JPG 800×600 до 300 КБ",
    "Формат: JPEG. Размер изображения: 800 × 600 пикселей. Размер файла: не более 300 КБ.",
    "Лимит: 0,3 МБ; высота 600 px; ширина 800 px; формат JPG",
    "Требования к фото:\nJPG\n800 на 600 пикселей\nдо 300 000 байт",
  ]) expect(parseRequirements(text), text).toEqual(expected);
});
test("неоднозначные, частичные и неподдерживаемые условия не превращаются в успешный разбор", () => {
  for (const text of [
    "JPG 800×600 до 200 или 300 КБ", "JPG 800×600 до 300 КБ, не менее 300 DPI",
    "JPG 800×600 до 300 КБ до 500 КБ", "JPG или PNG 800×600 до 300 КБ",
    "JPG 800 на 600 до 300 КБ", "JPG 800×600 300 КБ", "JPG 800×600 до 0,3005 МБ",
    "JPG 800×600 до 300 КБ, белый фон", "JPG 800×600", "до 300 КБ",
    "JPG 800×600 до 300 КБ; ширина 800", "HEIC 800×600 до 300 КБ", "JPG 9000×600 до 300 КБ",
  ]) expect(parseRequirements(text), text).toBeUndefined();
});
