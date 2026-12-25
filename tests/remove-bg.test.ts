import { expect, test } from "vitest";
import { modelInput, maskPixels } from "../src/tools/remove-bg/model";

test("модель получает отдельные каналы RGB и белую подложку вместо скрытых пикселей", () => {
  const values = modelInput(new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0]));
  const expected = [0.515 / 0.229, 0.515 / 0.229, -0.456 / 0.224, 0.544 / 0.224, -0.406 / 0.225, 0.594 / 0.225];
  expect(values).toHaveLength(expected.length);
  expected.forEach((v, i) => expect(values[i]).toBeCloseTo(v));
});

test("маска сохраняет мягкие края и отбрасывает результат без объекта", () => {
  expect([...maskPixels(new Float32Array([0.1, 0.5, 0.9]))]).toEqual([
    255, 255, 255, 0, 255, 255, 255, 128, 255, 255, 255, 255,
  ]);
  expect(() => maskPixels(new Float32Array([0.001, 0.002]))).toThrow(/объект/);
  expect(() => maskPixels(new Float32Array([0, NaN, 1]))).toThrow(/объект/);
});
