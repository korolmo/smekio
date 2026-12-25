export type Requirements = { kind: string; w: number; h: number; kb: number };
export function validRequirements({ kind, w, h, kb }: Requirements) {
  return ["jpeg", "png", "webp"].includes(kind) && [w, h, kb].every(Number.isInteger) && w >= 1 && h >= 1 &&
    Math.max(w, h) <= 8192 && w * h <= 16_000_000 && kb >= 1 && kb <= 1_000_000;
}

const boundary = "(?=$|[\\s.,;!?])";
const pixels = "(?:px|пкс|пиксел(?:ей|я|ь|и))";
const format = new RegExp("^(?:формат(?: файла)?\\s*[:=]?\\s*)?(jpe?g|png|webp)" + boundary, "i");
const pair = new RegExp("^(?:размер(?:ы)?(?: изображения| фото)?\\s*[:=]?\\s*)?(\\d+)\\s*([×xх]|на)\\s*(\\d+)(?:\\s*(" + pixels + "))?" + boundary, "i");
const side = new RegExp("^(ширина|высота)\\s*[:=]?\\s*(\\d+)(?:\\s*" + pixels + ")?" + boundary, "i");
const limit = new RegExp("^(?:(?:размер файла|вес(?: файла)?)\\s*[:=]?\\s*)?(?:до|не более|максимум|≤|лимит(?: файла)?\\s*[:=]?\\s*(?:до|не более)?)\\s*(\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+|\\d+(?:[.,]\\d+)?)\\s*(кб|мб|kb|mb|байт(?:а|ов)?)" + boundary, "i");

function kilobytes(value: string, unit: string) {
  const [whole, fraction = ""] = value.replace(/\s/g, "").split(/[.,]/);
  const decimals = fraction.replace(/0+$/, "");
  if (/^(мб|mb)$/i.test(unit)) {
    if (decimals.length > 3) return undefined;
    return Number(whole) * 1000 + Number(decimals.padEnd(3, "0"));
  }
  if (decimals) return undefined;
  return /^байт/i.test(unit) ? Number(whole) / 1000 : Number(whole);
}

// Consume complete, explicit clauses. An unknown clause or a repeated condition is a conflict.
export function parseRequirements(query: string): Requirements | undefined {
  let rest = query.trim().replace(/^требования к (?:фото|фотографии)\s*:\s*/i, "");
  const value: Partial<Requirements> = {};
  while (rest) {
    const matchFormat = format.exec(rest), matchPair = pair.exec(rest), matchSide = side.exec(rest), matchLimit = limit.exec(rest);
    let consumed: string;
    if (matchFormat && value.kind === undefined) {
      value.kind = matchFormat[1].toLowerCase().replace(/^jpg$/, "jpeg");
      consumed = matchFormat[0];
    } else if (matchPair && value.w === undefined && value.h === undefined && (matchPair[2].toLowerCase() !== "на" || matchPair[4])) {
      value.w = Number(matchPair[1]); value.h = Number(matchPair[3]);
      consumed = matchPair[0];
    } else if (matchSide) {
      const key = matchSide[1].toLowerCase() === "ширина" ? "w" : "h";
      if (value[key] !== undefined) return;
      value[key] = Number(matchSide[2]);
      consumed = matchSide[0];
    } else if (matchLimit && value.kb === undefined) {
      value.kb = kilobytes(matchLimit[1], matchLimit[2]);
      if (value.kb === undefined) return;
      consumed = matchLimit[0];
    } else return;
    rest = rest.slice(consumed.length).replace(/^[\s.,;!?]+/, "");
  }
  const { kind, w, h, kb } = value;
  if (kind === undefined || w === undefined || h === undefined || kb === undefined) return;
  const result = { kind, w, h, kb };
  if (validRequirements(result)) return result;
}
