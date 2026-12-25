import { checkPages, limits } from "./limits";

export function parseRanges(input: string, pageCount: number): number[][] {
  checkPages(pageCount);
  const groups: number[][] = [];
  let total = 0;
  for (const part of input.split(",")) {
    const match = /^\s*(\d+)\s*(?:[-–—]\s*(\d+)\s*)?$/.exec(part);
    if (!match) throw Error("Укажите номера страниц через запятую, например 1, 3-5.");
    const start = Number(match[1]), end = Number(match[2] ?? match[1]);
    if (start < 1 || start > end || end > pageCount)
      throw Error(`Проверьте номера страниц. В документе ${pageCount} стр.`);
    total += end - start + 1;
    if (total > limits.pages) throw Error(`За один раз можно выбрать до ${limits.pages} страниц.`);
    groups.push(Array.from({ length: end - start + 1 }, (_, index) => start + index));
  }
  return groups;
}
