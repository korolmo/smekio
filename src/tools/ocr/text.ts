import { parseRanges } from "../document-pdf/ranges";

export const maxSelectedPages = 30;
export function selectPages(input: string, count: number) {
  const pages = Array.from(new Set(parseRanges(input, count).flat()));
  if (pages.length > maxSelectedPages) throw Error(`За один раз выберите до ${maxSelectedPages} страниц.`);
  return pages;
}

type Item = { str: string; hasEOL: boolean; transform?: number[]; width?: number };
export function textFromItems(items: readonly (Item | object)[]) {
  let result = "", previous: Item | undefined;
  for (const item of items) {
    if (!("str" in item)) continue;
    const current = item as Item;
    const a = previous?.transform, b = current.transform;
    if (a && b && previous && !previous.hasEOL && current.str) {
      // Measure advance and line changes along the text baseline, even on rotated pages.
      const size = Math.hypot(a[2], a[3]);
      const length = Math.hypot(a[0], a[1]) || 1;
      const dx = b[4] - a[4], dy = b[5] - a[5];
      const advance = (dx * a[0] + dy * a[1]) / length;
      const across = (dy * a[0] - dx * a[1]) / length;
      if (Math.abs(across) > Math.max(2, size * 0.6)) result += "\n";
      else if (advance - (previous.width ?? 0) > size * 0.15 && !/\s$/.test(result) && !/^\s/.test(current.str)) result += " ";
    }
    result += current.str + (current.hasEOL ? "\n" : "");
    previous = current;
  }
  return result.trim();
}
