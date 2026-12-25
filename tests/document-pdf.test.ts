import { readFileSync } from "node:fs";
import { test, expect } from "vitest";
import { PDFDocument, degrees, StandardFonts, PDFArray, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { editPdf, extractPdf, extractPdfGroups, inspectPdf, mergePdfs } from "../src/tools/document-pdf/operations";

import { checkPages, checkSize, compatibilityWarning, limits } from "../src/tools/document-pdf/limits";

async function pdf(sizes: [number, number, number][]) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const [width, height, rotation] of sizes) {
    const page = doc.addPage([width, height]);
    page.setRotation(degrees(rotation));
    page.drawText(`Page ${width}`, { font, x: 10, y: 30 });
  }
  return doc.save();
}

async function geometry(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map(page => [page.getWidth(), page.getHeight(), page.getRotation().angle]);
}

async function textOperators(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map(page => {
    const contents = page.node.Contents()!;
    const streams = contents instanceof PDFArray ? contents.asArray().map(ref => doc.context.lookup(ref)) : [contents];
    return streams.map(stream => {
      if (!(stream instanceof PDFRawStream)) throw Error("Missing page content stream");
      return new TextDecoder().decode(decodePDFRawStream(stream).decode());
    }).join("\n");
  });
}

test("ordered merge and extraction retain original page boxes and rotation", async () => {
  const first = await pdf([[200, 300, 90], [400, 500, 0]]);
  const second = await pdf([[600, 700, 270]]);
  expect(await inspectPdf(first)).toBe(2);
  const merged = await mergePdfs([second, first]);
  expect(await geometry(merged)).toEqual([[600, 700, 270], [200, 300, 90], [400, 500, 0]]);
  expect(await textOperators(merged)).toEqual([...(await textOperators(second)), ...(await textOperators(first))]);
  expect(await geometry(await extractPdf(merged, [1, 3]))).toEqual([[600, 700, 270], [400, 500, 0]]);
  await expect(extractPdf(first, [3])).rejects.toThrow(/страниц/);
  await expect(mergePdfs([first])).rejects.toThrow(/два/);
  await expect(inspectPdf(new TextEncoder().encode("not PDF"))).rejects.toThrow(/PDF/);
});

test("separate PDF groups preserve order and can be reopened", async () => {
  const input = await pdf([[200, 300, 90], [400, 500, 0], [600, 700, 270]]);
  const outputs = await extractPdfGroups(input, [[3], [1, 2]]);
  expect(await geometry(outputs[0])).toEqual([[600, 700, 270]]);
  expect(await geometry(outputs[1])).toEqual([[200, 300, 90], [400, 500, 0]]);
  await expect(extractPdfGroups(input, [[1], [4]])).rejects.toThrow(/страниц/);
});

test("visual page editing copies the original content and adds rotation modulo 360", async () => {
  const input = await pdf([[200, 300, 90], [400, 500, 0], [600, 700, 270]]);
  const result = await editPdf(input, [{ number: 3, turns: 2 }, { number: 1, turns: 3 }]);
  expect(await geometry(result)).toEqual([[600, 700, 90], [200, 300, 0]]);
  const content = await textOperators(input);
  expect(await textOperators(result)).toEqual([content[2], content[0]]);
  await expect(editPdf(input, [])).rejects.toThrow();
  await expect(editPdf(input, [{ number: 4, turns: 0 }])).rejects.toThrow(/страниц/);
  await expect(editPdf(input, [{ number: 1, turns: 4 }])).rejects.toThrow(/страниц/);
});

test("encrypted PDFs are refused in all operations", async () => {
  const encrypted = new Uint8Array(readFileSync(new URL("./fixtures/encrypted.pdf", import.meta.url)));
  const open = await pdf([[200, 300, 0]]);
  await expect(inspectPdf(encrypted)).rejects.toThrow(/зашифрован/);
  await expect(mergePdfs([open, encrypted])).rejects.toThrow(/зашифрован/);
  await expect(extractPdf(encrypted, [1])).rejects.toThrow(/зашифрован/);
});

test("resource limits count files, bytes and pages independently", async () => {
  expect(() => checkSize([{ size: limits.fileBytes - 1 }])).not.toThrow();
  expect(compatibilityWarning(limits.fileBytes - 1)).toBe("");
  expect(compatibilityWarning(limits.fileBytes)).toBe("");
  expect(compatibilityWarning(limits.fileBytes + 1)).toContain("32 МиБ");
  expect(() => checkSize([{ size: limits.fileBytes }])).not.toThrow();
  expect(() => checkSize([{ size: limits.fileBytes + 1 }])).toThrow(/32 МиБ/);
  expect(() => checkSize(Array.from({ length: 3 }, () => ({ size: limits.fileBytes })))).toThrow(/64 МиБ/);
  expect(() => checkSize(Array.from({ length: limits.files + 1 }, () => ({ size: 1 })))).toThrow(/20 PDF/);
  expect(() => checkPages(limits.pages)).not.toThrow();
  expect(() => checkPages(limits.pages + 1)).toThrow(/500 страниц/);
  const empty = await PDFDocument.create();
  await expect(inspectPdf(await empty.save({ addDefaultPage: false }))).rejects.toThrow(/страниц/);
});
