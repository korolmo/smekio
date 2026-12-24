export type Unit = "мм" | "см" | "м";
export interface Length {
  ticks: number;
  unit: Unit;
}
const factors = { мм: 10, см: 100, м: 10000 };
export function parseLength(raw: string, unit: Unit, allowZero = false): Length {
  const input = raw.trim();
  if (!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d+)?$/.test(input))
    throw new RangeError("Введите положительное число");
  const [whole, fraction = ""] = input
    .replace(/[ \u00a0\u202f]/g, "")
    .split(/[.,]/);
  const precision = String(factors[unit]).length - 1;
  if (fraction.length > precision)
    throw new RangeError("Слишком много знаков после запятой");
  const exact =
    BigInt(whole) * BigInt(factors[unit]) +
    BigInt(fraction.padEnd(precision, "0"));
  if ((!allowZero && exact === 0n) || exact > BigInt(Number.MAX_SAFE_INTEGER))
    throw new RangeError("Число вне допустимого диапазона");
  return { ticks: Number(exact), unit };
}
export function numberText(value: Length): string {
  const factor = BigInt(factors[value.unit]),
    ticks = BigInt(value.ticks);
  const integer = (ticks / factor)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const decimal = (ticks % factor)
    .toString()
    .padStart(String(factor).length - 1, "0")
    .replace(/0+$/, "");
  return integer + (decimal ? "," + decimal : "");
}
export function formatLength(value: Length): string {
  return `${numberText(value)} ${value.unit}`;
}

