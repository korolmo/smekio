import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, type PDFObject } from "pdf-lib";
import { loadPdf } from "../document-pdf/operations";

export type DocumentInfo = { pages: number; eligible: number; skipped: number };
export type CompressionResult = { state: "fit" | "reduced" | "unmet" | "unchanged"; bytes?: Uint8Array; changed: number };
export type Progress = { attempt: number; attempts: number; image: number; images: number };
export type Encode = (bytes: Uint8Array, width: number, height: number, quality: number) => Promise<Uint8Array | undefined>;
const name = PDFName.of;
const ordinaryKeys = new Set(["Type", "Subtype", "Width", "Height", "ColorSpace", "BitsPerComponent", "Filter", "Length", "Interpolate", "Name"]);
const limitQualities = [0.92, 0.86, 0.80, 0.74, 0.68];

// The standard sRGB profile emitted by the Chromium and WebKit canvas encoders.
const canvasSrgb = "12afb4d9953adee0607d347daee5b78b18d6b3cab2d572b88970703f5edb37bc";
async function ordinaryProfile(bytes: Uint8Array) {
  if (bytes.length !== 470 || new TextDecoder().decode(bytes.subarray(0, 12)) !== "ICC_PROFILE\0" || bytes[12] !== 1 || bytes[13] !== 1) return false;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.slice(14) as Uint8Array<ArrayBuffer>));
  return Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("") === canvasSrgb;
}
// Inspect ordinary 8-bit, three-component JPEGs with matching geometry.
// EXIF orientation, other ICC profiles and Adobe transform markers are preserved in unsupported images.
export async function ordinaryJpeg(bytes: Uint8Array, width: number, height: number) {
  if (bytes.length < 20 || bytes[0] !== 255 || bytes[1] !== 216 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) return false;
  const read16 = (i: number) => (bytes[i] << 8) | bytes[i + 1];
  let frame = false, profile = false;
  for (let i = 2; i + 4 <= bytes.length;) {
    if (bytes[i++] !== 255) return false;
    while (i < bytes.length && bytes[i] === 255) i++;
    const marker = bytes[i++];
    if (i + 2 > bytes.length) return false;
    const length = read16(i);
    if (length < 2 || i + length > bytes.length) return false;
    if (marker === 0xda) return frame;
    if (marker === 0xe1 || marker === 0xee) return false;
    if (marker === 0xe2) {
      if (profile || !await ordinaryProfile(bytes.subarray(i + 2, i + length))) return false;
      profile = true;
    }
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (frame || length !== 17 || bytes[i + 2] !== 8 || read16(i + 3) !== height ||
          read16(i + 5) !== width || bytes[i + 7] !== 3 ||
          bytes[i + 8] !== 1 || bytes[i + 11] !== 2 || bytes[i + 14] !== 3) return false;
      frame = true;
    }
    i += length;
  }
  return false;
}

type Candidate = { ref: PDFRef; stream: PDFRawStream; width: number; height: number };
function dictionaries(doc: PDFDocument) {
  const masks = new Set<string>();
  const seen = new Set<PDFObject>();
  const work = doc.context.enumerateIndirectObjects().map(([, object]) => object);
  while (work.length) {
    const object = work.pop()!;
    if (seen.has(object)) continue;
    seen.add(object);
    const dictionary = object instanceof PDFRawStream ? object.dict : object instanceof PDFDict ? object : undefined;
    if (dictionary) {
      if (dictionary.lookup(name("Type")) === name("Sig") || dictionary.lookup(name("Type")) === name("DocTimeStamp") ||
          dictionary.lookup(name("FT")) === name("Sig") || dictionary.has(name("ByteRange")) || dictionary.has(name("DocMDP")))
        throw Error("PDF содержит цифровую подпись или поле подписи. Сжатие такого документа недоступно.");
      for (const key of ["Mask", "SMask"]) {
        const ref = dictionary.get(name(key));
        if (ref instanceof PDFRef) masks.add(ref.toString());
      }
      for (const [, value] of dictionary.entries()) if (!(value instanceof PDFRef)) work.push(value);
    } else if (object instanceof PDFArray) {
      for (const value of object.asArray()) if (!(value instanceof PDFRef)) work.push(value);
    }
  }
  return masks;
}
async function candidates(doc: PDFDocument) {
  const masks = dictionaries(doc);
  const images: Candidate[] = [];
  let skipped = 0;
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.dict.lookup(name("Subtype")) !== name("Image")) continue;
    const d = object.dict;
    const numeric = (key: string) => {
      const value = d.lookup(name(key));
      return value instanceof PDFNumber ? value.asNumber() : NaN;
    };
    const width = numeric("Width"), height = numeric("Height");
    if (masks.has(ref.toString()) || d.keys().some(key => !ordinaryKeys.has(key.decodeText())) ||
        d.lookup(name("Filter")) !== name("DCTDecode") || d.lookup(name("ColorSpace")) !== name("DeviceRGB") ||
        numeric("BitsPerComponent") !== 8 || !Number.isInteger(width) || !Number.isInteger(height) ||
        width < 1 || height < 1 || width * height > 16_000_000 || Math.max(width, height) > 8192 ||
        !await ordinaryJpeg(object.getContents(), width, height)) {
      skipped++;
      continue;
    }
    images.push({ ref, stream: object, width, height });
  }
  return { images, info: { pages: doc.getPageCount(), eligible: images.length, skipped } };
}

export async function inspectDocument(bytes: Uint8Array): Promise<DocumentInfo> {
  return (await candidates(await loadPdf(bytes))).info;
}

export async function compressDocument(bytes: Uint8Array, target: number | null, encode: Encode,
    progress: (value: Progress) => void): Promise<CompressionResult> {
  if (target !== null && (!Number.isSafeInteger(target) || target <= 0)) throw Error("Проверьте максимальный размер PDF.");
  const doc = await loadPdf(bytes);
  const { images } = await candidates(doc);
  if (target !== null && bytes.length <= target) return { state: "fit", changed: 0 };
  if (!images.length) return { state: "unchanged", changed: 0 };
  const qualities = target === null ? [0.86] : limitQualities;
  let best: Uint8Array | undefined, bestChanged = 0;
  const failed = new Set<PDFRef>();
  for (const [attempt, quality] of qualities.entries()) {
    let changed = 0;
    for (const [index, image] of images.entries()) {
      progress({ attempt: attempt + 1, attempts: qualities.length, image: index + 1, images: images.length });
      const original = image.stream.getContents();
      doc.context.assign(image.ref, image.stream);
      if (failed.has(image.ref)) continue;
      const encoded = await encode(original, image.width, image.height, quality);
      if (!encoded || !await ordinaryJpeg(encoded, image.width, image.height)) { failed.add(image.ref); continue; }
      if (encoded.length >= original.length) continue;
      const dictionary = image.stream.dict.clone(doc.context);
      dictionary.set(name("Length"), PDFNumber.of(encoded.length));
      doc.context.assign(image.ref, PDFRawStream.of(dictionary, encoded));
      changed++;
    }
    if (!changed) continue;
    const result = await doc.save({ addDefaultPage: false, updateFieldAppearances: false });
    if (result.length >= bytes.length) continue;
    if (!best || result.length < best.length) { best = result; bestChanged = changed; }
    if (target === null || result.length <= target) return { state: "reduced", bytes: result, changed };
  }
  return best ? { state: "unmet", bytes: best, changed: bestChanged } : { state: "unchanged", changed: 0 };
}
