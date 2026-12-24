import { test, expect } from "vitest";
import { run } from "../src/app/jobs";
import { original, derive } from "../src/app/session";
test("отмена не даёт следующей работе обогнать освобождение декодера", async () => {
  const log: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const a = new AbortController();
  const first = run(async () => {
    log.push("start");
    await gate;
    log.push("release");
  }, a.signal);
  await Promise.resolve();
  const second = run(async () => {
    log.push("second");
  }, new AbortController().signal);
  a.abort();
  await Promise.resolve();
  expect(log).toEqual(["start"]);
  release();
  await first;
  await second;
  expect(log).toEqual(["start", "release", "second"]);
});
test("одинаковые имена и байты сохраняют отдельные версии", () => {
  const file = new File(["data"], "a.png");
  const a = original(file),
    b = original(file);
  expect(a.id).not.toBe(b.id);
  const rows = [a, b];
  const copy = derive(a, file, "c.png", "compressed");
  rows.splice(0, 1);
  expect(rows[0].blob).toBe(file);
  expect(copy.original).toBe(file);
  expect(copy.parentId).toBe(a.id);
  expect(copy.id).not.toBe(a.id);
});
