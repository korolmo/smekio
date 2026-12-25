export function parsePdfLimit(value: string, unit: string): number | null {
  const text = value.trim();
  if (!text) return null;
  if (!/^\d+(?:[.,]\d+)?$/.test(text)) return NaN;
  const [whole, fraction = ""] = text.split(/[.,]/);
  const places = unit === "1000" ? 3 : 6;
  const bytes = Number(whole + fraction.padEnd(places, "0").slice(0, places));
  return Number.isSafeInteger(bytes) && bytes > 0 ? bytes : NaN;
}
