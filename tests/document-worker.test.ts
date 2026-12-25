import { afterEach, expect, test, vi } from "vitest";
import { execute, type Reply } from "../src/tools/document-pdf/client";

class StubWorker {
  static current: StubWorker;
  constructor() { StubWorker.current = this; }
  onmessage?: (message: MessageEvent<Reply>) => void;
  postMessage = vi.fn();
  terminate = vi.fn();
}

afterEach(() => vi.unstubAllGlobals());

test("cancel terminates worker and returns no output", async () => {
  vi.stubGlobal("Worker", StubWorker);
  const controller = new AbortController();
  const request = { kind: "inspect" as const, files: [new Blob(["PDF"])] };
  const result = execute(request, controller.signal);
  const worker = StubWorker.current;
  expect(worker.postMessage).toHaveBeenCalledWith(request);
  controller.abort();
  await expect(result).rejects.toMatchObject({ name: "AbortError" });
  expect(worker.terminate).toHaveBeenCalledOnce();
});

test("worker is released after successful processing", async () => {
  vi.stubGlobal("Worker", StubWorker);
  const result = execute({ kind: "inspect", files: [new Blob(["PDF"])] }, new AbortController().signal);
  const worker = StubWorker.current;
  worker.onmessage!({ data: { value: 3 } } as MessageEvent<Reply>);
  await expect(result).resolves.toBe(3);
  expect(worker.terminate).toHaveBeenCalledOnce();
});
