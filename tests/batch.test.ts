import { test, expect } from "vitest";
import { summary } from "../src/tools/compress/batch";
test("повторяет только ошибки и отменённые, сохраняет готовые", () => {
  const counts = summary(["waiting", "error", "ready", "cancelled", "working", "ready"]);
  expect(counts).toEqual({ ready: 2, retry: 2, finished: 4 });
});
