import { encode } from "../../media/raster";

// Only accept a fresh truecolour canvas export. Keep the original IDAT ranges
// without copying the whole image into JS memory or carrying ancillary chunks.
export async function exportPng(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const blob = await encode(canvas, "image/png", undefined, signal);
  const invalid = () => Error("Не удалось проверить PNG. Попробуйте сохранить ещё раз.");
  signal.throwIfAborted();
  const header = new DataView(await blob.slice(0, 33).arrayBuffer());
  if (header.byteLength !== 33 || header.getUint32(0) !== 0x89504e47 ||
      header.getUint32(4) !== 0x0d0a1a0a || header.getUint32(8) !== 13 ||
      header.getUint32(12) !== 0x49484452 || ![2, 6].includes(header.getUint8(25)) ||
      header.getUint32(16) !== canvas.width || header.getUint32(20) !== canvas.height)
    throw invalid();
  const parts: Blob[] = [];
  let start = 0, offset = 33, pixels = false;
  while (offset + 12 <= blob.size) {
    signal.throwIfAborted();
    const chunk = new DataView(await blob.slice(offset, offset + 8).arrayBuffer());
    const end = offset + 12 + chunk.getUint32(0);
    if (end > blob.size) throw invalid();
    const type = chunk.getUint32(4);
    if (type === 0x49444154) pixels = true; // IDAT
    else if (type === 0x49454e44 && pixels && end === offset + 12) { // IEND
      parts.push(blob.slice(start, end));
      return new Blob(parts, { type: "image/png" });
    } else {
      if (!(chunk.getUint8(4) & 32)) throw invalid(); // Unknown critical chunk
      if (start < offset) parts.push(blob.slice(start, offset));
      start = end;
    }
    offset = end;
  }
  throw invalid();
}
