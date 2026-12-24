import type { Length } from "./measure";
export interface Point {
  u: number;
  v: number;
}
export type Mark =
  | { id: string; kind: "dimension"; a: Point; b: Point; value: Length }
  | { id: string; kind: "callout"; a: Point; b: Point; text: string };
export interface PhotoDoc {
  id: string;
  W: number;
  H: number;
  revision: number;
  marks: Mark[];
}
export function createDocument(W: number, H: number): PhotoDoc {
  return { id: crypto.randomUUID(), W, H, revision: 0, marks: [] };
}
function distinct(a: Point, b: Point) {
  if (a.u === b.u && a.v === b.v)
    throw new RangeError("Выберите две разные точки");
}
function update(doc: PhotoDoc, marks: Mark[]): PhotoDoc {
  return { ...doc, revision: doc.revision + 1, marks };
}
export function addDimension(
  doc: PhotoDoc,
  a: Point,
  b: Point,
  value: Length,
): PhotoDoc {
  distinct(a, b);
  return update(doc, [
    ...doc.marks,
    { id: crypto.randomUUID(), kind: "dimension", a, b, value },
  ]);
}
export function addCallout(
  doc: PhotoDoc,
  a: Point,
  b: Point,
  text: string,
): PhotoDoc {
  distinct(a, b);
  if (!text.trim()) throw new RangeError("Введите текст");
  return update(doc, [
    ...doc.marks,
    { id: crypto.randomUUID(), kind: "callout", a, b, text: text.trim() },
  ]);
}
export function replaceMark(doc: PhotoDoc, mark: Mark): PhotoDoc {
  distinct(mark.a, mark.b);
  return update(
    doc,
    doc.marks.map((item) => (item.id === mark.id ? mark : item)),
  );
}
export function removeMark(doc: PhotoDoc, id: string): PhotoDoc {
  return update(
    doc,
    doc.marks.filter((item) => item.id !== id),
  );
}
