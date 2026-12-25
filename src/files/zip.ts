export function checkZip32(count: number, offset: number, centralSize: number) {
  if (count > 65535 || offset + centralSize + 22 > 0xffffffff)
    throw Error("Архив слишком большой. Скачайте часть серии.");
}
// ZIP STORE (no recompression): UTF-8 filenames, CRC32 and standard ZIP32 records.
// Independent extraction in check-batch.cjs verifies the browser-generated archive.
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i >>> 0;
});
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function record(length: number, fields: number[][]) {
  const bytes = new Uint8Array(length),
    view = new DataView(bytes.buffer);
  for (const [offset, value, width] of fields)
    view[width === 2 ? "setUint16" : "setUint32"](offset, value, true);
  return bytes;
}
export function unique(name: string, used: Set<string>) {
  const clean = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "") || "Фото";
  const dot = clean.lastIndexOf("."),
    stem = dot > 0 ? clean.slice(0, dot) : clean,
    ext = dot > 0 ? clean.slice(dot) : "";
  let candidate = clean,
    n = 2;
  while (used.has(candidate.normalize("NFC").toLowerCase())) candidate = `${stem} (${n++})${ext}`;
  used.add(candidate.normalize("NFC").toLowerCase());
  return candidate;
}
export async function create(entries: { blob: Blob; name: string }[], valid = () => true) {
  const parts = [],
    central = [],
    used = new Set<string>(),
    encoder = new TextEncoder();
  let offset = 0,
    centralSize = 0;
  if (entries.length > 65535)
    throw Error("Слишком много файлов для одного ZIP. Скачайте часть серии.");
  for (const entry of entries) {
    if (!valid()) throw Error("Отменено");
    const name = encoder.encode(unique(entry.name, used)),
      blob = entry.blob,
      n = blob.size;
    if (name.length > 65535 || n > 0xffffffff || offset + 30 + name.length + n > 0xffffffff)
      throw Error("Архив слишком большой. Скачайте часть серии.");
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    if (!valid()) throw Error("Отменено");
    const local = record(30, [
      [0, 0x04034b50, 4],
      [4, 20, 2],
      [6, 0x800, 2],
      [12, 33, 2],
      [14, crc, 4],
      [18, n, 4],
      [22, n, 4],
      [26, name.length, 2],
    ]);
    const info = record(46, [
      [0, 0x02014b50, 4],
      [4, 20, 2],
      [6, 20, 2],
      [8, 0x800, 2],
      [14, 33, 2],
      [16, crc, 4],
      [20, n, 4],
      [24, n, 4],
      [28, name.length, 2],
      [42, offset, 4],
    ]);
    parts.push(local, name, blob);
    central.push(info, name);
    offset += local.length + name.length + n;
    centralSize += info.length + name.length;
  }
  checkZip32(entries.length, offset, centralSize);
  const end = record(22, [
    [0, 0x06054b50, 4],
    [8, entries.length, 2],
    [10, entries.length, 2],
    [12, centralSize, 4],
    [16, offset, 4],
  ]);
  return new Blob([...parts, ...central, end], { type: "application/zip" });
}
