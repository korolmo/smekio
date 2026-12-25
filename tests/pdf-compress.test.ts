import { test, expect, vi } from "vitest";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { compressDocument, inspectDocument, ordinaryJpeg } from "../src/tools/pdf-compress/operations";
import { parsePdfLimit } from "../src/tools/pdf-limit";

// Header and synthetic payload exercise PDF stream management with a stub encoder.
// Real JPEG decoding and output are exercised in Playwright.
function jpeg(payload: number) {
  const header = [255, 216, 255, 192, 0, 17, 8, 0, 100, 0, 100, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0,
    255, 218, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0];
  return Uint8Array.from([...header, ...Array(payload).fill(42), 255, 217]);
}
async function document() {
  const doc = await PDFDocument.create();
  const image = await doc.embedJpg(jpeg(10000));
  for (let i = 0; i < 2; i++) doc.addPage([200, 300]).drawImage(image, { width: 100, height: 100 });
  return doc.save();
}

test("same JPEG reference processed once, untouched if the complete PDF fits", async () => {
  const source = await document();
  expect(await inspectDocument(source)).toEqual({ pages: 2, eligible: 1, skipped: 0 });
  const encode = vi.fn(async () => jpeg(1000));
  expect(await compressDocument(source, source.length, encode, () => {})).toEqual({ state: "fit", changed: 0 });
  expect(encode).not.toHaveBeenCalled();
  const result = await compressDocument(source, null, encode, () => {});
  expect(encode).toHaveBeenCalledOnce();
  expect(result.state).toBe("reduced");
  expect(result.changed).toBe(1);
  expect(result.bytes!.length).toBeLessThan(source.length);
  const output = await PDFDocument.load(result.bytes!);
  expect(output.getPageCount()).toBe(2);
  const images = output.context.enumerateIndirectObjects().filter(([, object]) => object instanceof PDFRawStream && object.dict.lookup(PDFName.of("Subtype")) === PDFName.of("Image"));
  expect(images).toHaveLength(1);
  expect((images[0][1] as PDFRawStream).getContents()).toEqual(jpeg(1000));
});

test("five attempts use the original stream and return the smallest real PDF when target is impossible", async () => {
  const source = await document();
  const encode = vi.fn(async (original: Uint8Array, width: number, height: number, quality: number) => {
    expect(original).toEqual(jpeg(10000)); expect([width, height]).toEqual([100, 100]);
    return jpeg(Math.floor(quality * 1000));
  });
  const result = await compressDocument(source, 1, encode, () => {});
  expect(encode.mock.calls.map(call => call[3])).toEqual([0.92, 0.86, 0.8, 0.74, 0.68]);
  expect(result.state).toBe("unmet");
  const out = await PDFDocument.load(result.bytes!);
  const image = out.context.enumerateIndirectObjects().find(([, object]) => object instanceof PDFRawStream && object.dict.lookup(PDFName.of("Subtype")) === PDFName.of("Image"))![1] as PDFRawStream;
  expect(image.getContents()).toEqual(jpeg(680));
  const unchanged = await compressDocument(source, null, async () => jpeg(12000), () => {});
  expect(unchanged).toEqual({state: "unchanged", changed: 0});
});

test("nonstandard metadata and mismatched geometry fail the JPEG gate, decimal limits are exact", async () => {
  const bytes = jpeg(100);
  expect(await ordinaryJpeg(bytes, 100, 100)).toBe(true);
  expect(await ordinaryJpeg(bytes, 101, 100)).toBe(false);
  for (const marker of [0xe1, 0xe2, 0xee]) {
    const modified = Uint8Array.from([255, 216, 255, marker, 0, 4, 0, 1, ...bytes.slice(2)]);
    expect(await ordinaryJpeg(modified, 100, 100)).toBe(false);
  }
  expect(parsePdfLimit("0,100001", "1000000")).toBe(100001);
  expect(parsePdfLimit("1.001", "1000")).toBe(1001);
  expect(parsePdfLimit("", "1000")).toBeNull();
  expect(parsePdfLimit("-1", "1000")).toBeNaN();
});
