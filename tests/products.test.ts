import { describe, expect, it } from "vitest";
import { contour, placement } from "../src/tools/products/card";

describe("Фото товаров", () => {
  it("центрирует по контуру, включая полупрозрачные края", () => {
    const rgba = new Uint8ClampedArray(10 * 8 * 4);
    rgba[(2 * 10 + 5) * 4 + 3] = 1;
    rgba[(5 * 10 + 8) * 4 + 3] = 255;
    expect(contour(rgba, 10, 8)).toEqual({ x: 5, y: 2, w: 4, h: 4 });
    expect(placement(4, 2, 300, 400, 10)).toEqual({ x: 30, y: 140, w: 240, h: 120 });
  });
  it("отклоняет пустой контур", () => {
    expect(() => contour(new Uint8ClampedArray(4), 1, 1)).toThrow();
  });
});
