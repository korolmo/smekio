import { degrees, PDFDocument } from "pdf-lib";
import { checkPages, checkSize, limits } from "./limits";

export async function loadPdf(bytes: Uint8Array) {
  checkSize([{ size: bytes.length }]);
  const decoder = new TextDecoder();
  if (!/^%PDF-[12]\.\d/.test(decoder.decode(bytes.subarray(0, 8))) ||
      !/%%EOF\s*$/.test(decoder.decode(bytes.subarray(-1024))))
    throw Error("Не удалось прочитать PDF. Проверьте целостность файла.");
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { throwOnInvalidObject: true, updateMetadata: false });
    checkPages(doc.getPageCount());
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Input document to `PDFDocument.load` is encrypted."))
      throw Error("PDF защищён паролем или зашифрован.");
    throw Error("Не удалось обработать PDF. Файл повреждён, не поддерживается или содержит слишком много страниц.");
  }
  return doc;
}

export async function inspectPdf(bytes: Uint8Array) {
  return (await loadPdf(bytes)).getPageCount();
}

async function copy(target: PDFDocument, source: PDFDocument, indices: number[]) {
  checkPages(target.getPageCount() + indices.length);
  for (const page of await target.copyPages(source, indices)) target.addPage(page);
}

async function save(doc: PDFDocument) {
  const bytes = await doc.save({ addDefaultPage: false, updateFieldAppearances: false });
  if (bytes.length > limits.outputBytes) throw Error("Готовый PDF превышает 96 МиБ.");
  return bytes;
}

export async function mergePdfs(files: readonly Uint8Array[]) {
  if (files.length < 2) throw Error("Выберите хотя бы два PDF.");
  checkSize(files.map(file => ({ size: file.length })));
  const target = await PDFDocument.create();
  for (const bytes of files) {
    const source = await loadPdf(bytes);
    await copy(target, source, source.getPageIndices());
  }
  return save(target);
}

export async function extractPdfGroups(bytes: Uint8Array, groups: readonly (readonly number[])[]) {
  const source = await loadPdf(bytes);
  checkPages(groups.reduce((sum, pages) => sum + pages.length, 0));
  if (groups.some(pages => !pages.length || pages.some(page =>
    !Number.isInteger(page) || page < 1 || page > source.getPageCount())))
    throw Error("Проверьте номера страниц.");
  const results: Uint8Array[] = [];
  let size = 0;
  for (const pages of groups) {
    const target = await PDFDocument.create();
    await copy(target, source, pages.map(page => page - 1));
    const result = await save(target);
    size += result.length;
    if (size > limits.outputBytes) throw Error("Готовые PDF превышают 96 МиБ.");
    results.push(result);
  }
  return results;
}

export async function extractPdf(bytes: Uint8Array, pages: readonly number[]) {
  return (await extractPdfGroups(bytes, [pages]))[0];
}

export type EditedPage = { number: number; turns: number };

export async function editPdf(bytes: Uint8Array, pages: readonly EditedPage[]) {
  const source = await loadPdf(bytes);
  checkPages(pages.length);
  if (!pages.length || pages.some(({ number, turns }) => !Number.isInteger(number) ||
    number < 1 || number > source.getPageCount() || !Number.isInteger(turns) || turns < 0 || turns > 3))
    throw Error("Проверьте выбранные страницы.");
  const target = await PDFDocument.create();
  const copies = await target.copyPages(source, pages.map(page => page.number - 1));
  copies.forEach((page, index) => {
    const angle = page.getRotation().angle;
    if (pages[index].turns) page.setRotation(degrees(((angle + pages[index].turns * 90) % 360 + 360) % 360));
    target.addPage(page);
  });
  return save(target);
}
