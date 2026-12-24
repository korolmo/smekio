import { test } from "vitest";
import assert from "node:assert/strict";
import { Pdf } from "../src/tools/photo-pdf/pdf";
test("A4, minimum margins and letterboxing", () => {
  const box = Pdf.layout(400, 300);
  assert.equal(box.width, 297);
  assert.equal(box.height, 210);
  assert.equal(box.h, 190);
  assert.equal(box.y, 10);
  assert(Math.abs(box.w - 253.33333) < 0.0001);
  assert.equal(Pdf.layout(40, 40).width, 210);
});
test("forced portrait, landscape and no margins", () => {
  const b = Pdf.layout(400, 300, { orientation: "portrait", margin: 0 });
  assert.equal(b.width, 210);
  assert.equal(b.h, 157.5);
  assert.equal(Pdf.layout(20, 30, { orientation: "landscape" }).width, 297);
});
test("fit to photo, no cropping", () => {
  const b = Pdf.layout(200, 300, { format: "photo" });
  assert.equal(b.width, 198);
  assert.equal(b.height, 297);
  assert.equal(b.x, 0);
  assert.throws(() => Pdf.layout(8192, 1, { format: "photo" }), /A4/);
});
test("encoded data budget, exactly at limit and one extra byte", () => {
  assert.equal(Pdf.addSize(67108860, 4), 67108864);
  assert.throws(() => Pdf.addSize(67108860, 5), /64 МиБ/);
});
