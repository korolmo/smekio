import type { PhotoDoc, Mark } from "./document";
interface Change {
  index: number;
  before?: Mark;
  after?: Mark;
}
export interface History {
  current: PhotoDoc;
  past: Change[];
  future: Change[];
}
export function startHistory(current: PhotoDoc): History {
  return { current, past: [], future: [] };
}
export function commit(h: History, next: PhotoDoc): History {
  const before = h.current.marks,
    after = next.marks;
  const index = Array.from(
    { length: Math.max(before.length, after.length) },
    (_, i) => i,
  ).find((i) => JSON.stringify(before[i]) !== JSON.stringify(after[i]));
  if (index === undefined) return h;
  const change: Change = {
    index,
    before:
      before.length <= after.length && before.length !== after.length
        ? undefined
        : before[index],
    after: after.length < before.length ? undefined : after[index],
  };
  return { current: next, past: [...h.past, change].slice(-50), future: [] };
}
function apply(doc: PhotoDoc, change: Change, reverse: boolean): PhotoDoc {
  const marks = [...doc.marks],
    from = reverse ? change.after : change.before,
    to = reverse ? change.before : change.after;
  marks.splice(change.index, from ? 1 : 0, ...(to ? [to] : []));
  return { ...doc, marks, revision: doc.revision + 1 };
}
export function undo(h: History): History {
  const change = h.past.at(-1);
  return change
    ? {
        current: apply(h.current, change, true),
        past: h.past.slice(0, -1),
        future: [...h.future, change],
      }
    : h;
}
export function redo(h: History): History {
  const change = h.future.at(-1);
  return change
    ? {
        current: apply(h.current, change, false),
        past: [...h.past, change],
        future: h.future.slice(0, -1),
      }
    : h;
}
