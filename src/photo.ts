export const MAX_BYTES = 20 * 1024 * 1024;
export function checkSize(w: number, h: number): void {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    w > 8192 ||
    h > 8192 ||
    w * h > 16000000
  )
    throw new RangeError("Выберите JPG или PNG до 16 Мп и 8192 px по стороне");
}
export function targetSize(w: number, h: number): [number, number] {
  const k = Math.min(1, 2560 / Math.max(w, h), Math.sqrt(4e6 / (w * h)));
  return [Math.max(1, Math.floor(w * k)), Math.max(1, Math.floor(h * k))];
}
function invalid(): never {
  throw new RangeError("Выберите статический JPG или PNG подходящего размера");
}
function tiffOrientation(bytes: DataView, t: number, end: number): number {
  if (end - t < 8) return invalid();
  const le = bytes.getUint16(t) === 0x4949;
  if (!le && bytes.getUint16(t) !== 0x4d4d) return invalid();
  if (bytes.getUint16(t + 2, le) !== 42) return invalid();
  const offset = t + bytes.getUint32(t + 4, le);
  if (offset + 2 > end) return invalid();
  const count = bytes.getUint16(offset, le);
  for (let i = 0; i < count; i++) {
    const p = offset + 2 + i * 12;
    if (p + 12 > end) return invalid();
    if (bytes.getUint16(p, le) === 0x112) {
      const value = bytes.getUint16(p + 8, le);
      if (value < 1 || value > 8) return invalid();
      return value;
    }
  }
  return 1;
}
function orientation(bytes: DataView, start: number, end: number): number {
  if (
    end - start < 6 ||
    bytes.getUint32(start) !== 0x45786966 ||
    bytes.getUint16(start + 4) !== 0
  )
    return 1;
  return tiffOrientation(bytes, start + 6, end);
}
export function inspectPhoto(buffer: ArrayBuffer): {
  w: number;
  h: number;
  orientation: number;
} {
  const b = new DataView(buffer);
  let w = 0,
    h = 0,
    o = 1;
  if (b.byteLength < 24) return invalid();
  if (b.getUint32(0) === 0x89504e47 && b.getUint32(4) === 0x0d0a1a0a) {
    if (b.getUint32(8) !== 13 || b.getUint32(12) !== 0x49484452)
      return invalid();
    w = b.getUint32(16);
    h = b.getUint32(20);
    let data = false;
    for (let i = 8; i + 8 <= b.byteLength;) {
      const n = b.getUint32(i),
        type = b.getUint32(i + 4);
      if (type === 0x6163544c) return invalid();
      if (type === 0x49444154) {
        data = true;
        break;
      }
      if (i + 12 + n > b.byteLength) return invalid();
      if (type === 0x65584966) o = tiffOrientation(b, i + 8, i + 8 + n);
      i += n + 12;
    }
    if (!data) return invalid();
  } else if (b.getUint16(0) === 0xffd8) {
    let scan = false;
    for (let i = 2; i + 4 <= b.byteLength;) {
      if (b.getUint8(i++) !== 0xff) return invalid();
      while (i < b.byteLength && b.getUint8(i) === 0xff) i++;
      if (i >= b.byteLength) return invalid();
      const m = b.getUint8(i++);
      if (m === 0xd9 || i + 2 > b.byteLength) return invalid();
      const n = b.getUint16(i);
      if (n < 2 || i + n > b.byteLength) return invalid();
      if (m === 0xda) {
        scan = true;
        break;
      }
      if (m === 0xe1) o = orientation(b, i + 2, i + n);
      if ([0xc0, 0xc1, 0xc2].includes(m)) {
        if (n < 8) return invalid();
        h = b.getUint16(i + 3);
        w = b.getUint16(i + 5);
      }
      i += n;
    }
    if (!scan) return invalid();
  } else return invalid();
  checkSize(w, h);
  return { w, h, orientation: o };
}
export async function openPhoto(file: File): Promise<ImageBitmap> {
  if (file.size > MAX_BYTES)
    throw new RangeError("Файл больше 20 МиБ. Выберите уменьшенную копию");
  const info = inspectPhoto(await file.slice(0, 1024 * 1024).arrayBuffer());
  const [w, h] = info.orientation >= 5 ? [info.h, info.w] : [info.w, info.h];
  const [resizeWidth, resizeHeight] = targetSize(w, h);
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
    resizeWidth,
    resizeHeight,
    resizeQuality: "high",
  });
  if (bitmap.width !== resizeWidth || bitmap.height !== resizeHeight) {
    bitmap.close();
    throw new Error("Не удалось определить ориентацию фото");
  }
  return bitmap;
}
