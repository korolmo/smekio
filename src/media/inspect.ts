// Inspect containers before asking the browser to allocate decoded pixels.
export async function inspectImage(file: Blob) {
  const n = file.size;
  let view: DataView,
    base = -1;
  async function read(offset: number, count: number) {
    if (base >= 0 && offset >= base && offset + count <= base + view.byteLength) return;
    base = offset;
    view = new DataView(await file.slice(offset, offset + Math.max(count, 16384)).arrayBuffer());
  }
  const u8 = (i: number) => view.getUint8(i - base),
    u16 = (i: number) => view.getUint16(i - base),
    u32 = (i: number) => view.getUint32(i - base);
  const tag = (i: number) => String.fromCharCode(u8(i), u8(i + 1), u8(i + 2), u8(i + 3));
  const bad = (): never => {
    throw Error("Файл не открылся. Выберите статичный JPG, PNG или WebP.");
  };
  const animated = () => {
    throw Error("Анимация не поддерживается. Выберите один кадр.");
  };
  let orientation = 1;
  async function exif(start: number, end: number) {
    if (end - start > 1048576) bad();
    await read(start, end - start);
    const data = new DataView(view.buffer, start - base, end - start);
    end -= start;
    start = 0;
    if (end >= 6 && data.getUint32(0) === 0x45786966) start += 6;

    if (start + 8 > end) bad();
    const le = data.getUint16(start) === 0x4949;
    if ((!le && data.getUint16(start) !== 0x4d4d) || data.getUint16(start + 2, le) !== 42) bad();
    const directory = start + data.getUint32(start + 4, le);
    if (directory + 2 > end) bad();
    const count = data.getUint16(directory, le);
    for (let i = 0; i < count; i++) {
      const p = directory + 2 + i * 12;
      if (p + 12 > end) bad();
      if (data.getUint16(p, le) === 274) {
        orientation = data.getUint16(p + 8, le);
        if (orientation < 1 || orientation > 8) bad();
        return;
      }
    }
  }
  function size(w: number, h: number, kind: "jpeg" | "png" | "webp") {
    if (!w || !h || w * h > 16000000 || Math.max(w, h) > 8192)
      throw Error("Выберите фото до 16 Мп и 8192 px по стороне.");
    return orientation >= 5 ? { w: h, h: w, kind } : { w, h, kind };
  }
  if (n < 12) bad();
  await read(0, 33);
  if (u16(0) === 0xffd8) {
    let w, h;
    for (let i = 2; i + 4 <= n;) {
      await read(i, 12);
      if (u8(i++) !== 255) bad();
      while (i < n && u8(i) === 255) {
        i++;
        await read(i, 12);
      }
      if (i + 3 > n) bad();
      const marker = u8(i++),
        len = u16(i);
      if (len < 2 || i + len > n) bad();
      if (marker === 0xda && w && h) return size(w, h, "jpeg");
      if (marker === 0xe1 && len >= 8 && tag(i + 2) === "Exif") await exif(i + 2, i + len);
      if ([192, 193, 194].includes(marker)) {
        if (len < 8 || w) bad();
        h = u16(i + 3);
        w = u16(i + 5);
      }
      i += len;
    }
  } else if (
    n >= 33 &&
    u32(0) === 0x89504e47 &&
    u32(4) === 0x0d0a1a0a &&
    u32(8) === 13 &&
    tag(12) === "IHDR"
  ) {
    const width = u32(16),
      height = u32(20);
    for (let i = 33; i + 12 <= n;) {
      await read(i, 8);
      const key = tag(i + 4),
        end = i + 8 + u32(i);
      if (end + 4 > n) bad();
      if (key === "acTL") animated();
      if (key === "eXIf") await exif(i + 8, end);
      if (key === "IDAT") return size(width, height, "png");
      i = end + 4;
    }
  } else if (tag(0) === "RIFF" && tag(8) === "WEBP") {
    const limit = view!.getUint32(4 - base, true) + 8;
    if (limit > n) bad();
    let w,
      h,
      frame = false;
    for (let i = 12; i + 8 <= limit;) {
      await read(i, 18);
      const key = tag(i),
        len = view!.getUint32(i + 4 - base, true),
        p = i + 8;
      if (p + len > limit) bad();
      if (key === "ANIM" || key === "ANMF") animated();
      if (key === "EXIF") await exif(p, p + len);
      if (key === "VP8X") {
        if (len !== 10 || w) bad();
        if (u8(p) & 2) animated();
        w = 1 + (view!.getUint32(p + 4 - base, true) & 0xffffff);
        h = 1 + (view!.getUint32(p + 6 - base, true) >>> 8);
        size(w, h, "webp");
      }
      if (key === "VP8 " || key === "VP8L") {
        const lossless = key === "VP8L";
        if (frame || len < (lossless ? 5 : 10)) bad();
        const bits = view!.getUint32(p + 1 - base, true);
        const a = lossless ? 1 + (bits & 16383) : view!.getUint16(p + 6 - base, true) & 16383;
        const b = lossless
          ? 1 + ((bits >>> 14) & 16383)
          : view!.getUint16(p + 8 - base, true) & 16383;
        if (w && (a !== w || b !== h)) bad();
        w = a;
        h = b;
        frame = true;
      }
      i = p + len + (len % 2);
    }
    if (frame && w && h) return size(w, h, "webp");
  }
  return bad();
}
