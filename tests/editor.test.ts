import { test, expect } from "vitest";
import { toPhoto, toScreen, centerAt, type View } from "../src/view";
import {
  createDocument,
  addDimension,
  removeMark,
  addCallout,
} from "../src/document";
import { parseLength } from "../src/measure";
import { startHistory, commit, undo, redo } from "../src/history";
test("координаты при вписывании, масштабировании и повороте экрана", () => {
  const v: View = { W: 1600, H: 1200, C: 320, D: 300, zoom: 1, pan: [0, 0] };
  const p = toPhoto(80, 210, v)!;
  expect(p).toEqual({ u: 0.25, v: 0.75 });
  expect([p.u * v.W, p.v * v.H]).toEqual([400, 900]);
  const r = centerAt({ ...v, C: 300, D: 320, zoom: 3 }, p, 150, 160);
  const pt = toScreen(p, r);
  expect(toPhoto(...pt, r)).toEqual(p);
  expect(toPhoto(20, 0, v)).toBeNull();
});
test("история, порядок, ветвление и предел", () => {
  const a = { u: 0.2, v: 0.3 },
    b = { u: 0.7, v: 0.5 };
  let h = startHistory(createDocument(600, 400));
  h = commit(h, addDimension(h.current, a, b, parseLength("94", "см")));
  h = commit(h, addDimension(h.current, a, b, parseLength("150", "см")));
  const before = h.current.marks;
  h = redo(undo(h));
  expect(h.current.marks).toEqual(before);
  h = commit(h, removeMark(h.current, before[0].id));
  expect(undo(h).current.marks).toEqual(before);
  h = undo(h);
  h = commit(h, addCallout(h.current, a, b, "Здесь плинтус"));
  expect(h.future).toHaveLength(0);
  for (let i = 0; i < 51; i++)
    h = commit(h, addDimension(h.current, a, b, parseLength("94", "см")));
  expect(h.past).toHaveLength(50);
});
