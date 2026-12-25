import { degrees, PDFDocument } from "pdf-lib";
import { limits } from "../document-pdf/limits";
import { loadPdf } from "../document-pdf/operations";

export type SearchPage = {
  number: number;
  layer?: { pdf: Uint8Array; x: number; y: number; width: number; height: number; rotation: number };
};

// Only raster pages get a new, invisible Tesseract page. Existing text and blank pages pass through.
export async function makeSearchable(bytes: Uint8Array, pages: SearchPage[]) {
  const source = await loadPdf(bytes);
  const target = await PDFDocument.create();
  const copies = await target.copyPages(source, pages.map(p => p.number - 1));
  for (const [i, page] of copies.entries()) {
    target.addPage(page);
    const layer = pages[i].layer;
    if (!layer) continue;
    const [text] = await target.embedPdf(layer.pdf);
    const { x, y, width, height, rotation } = layer;
    page.drawPage(text, { x, y, width, height, rotate: degrees(rotation) });
  }
  const output = await target.save({ addDefaultPage: false, updateFieldAppearances: false });
  if (output.length > limits.outputBytes) throw Error("Готовый PDF превышает 96 МиБ. Выберите меньше страниц.");
  return output;
}
