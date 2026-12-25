import { compressDocument, inspectDocument, type Encode } from "./operations";
import type { Input, Reply } from "./protocol";

const scope = self as unknown as { onmessage: (event: MessageEvent<Input>) => void; postMessage(message: Reply, transfer?: Transferable[]): void };
let resolveEncoded: ((bytes?: Uint8Array) => void) | undefined;
const encode: Encode = (source, width, height, quality) => new Promise(resolve => {
  resolveEncoded = resolve;
  const bytes = new Uint8Array(source);
  scope.postMessage({ kind: "encode", bytes, width, height, quality }, [bytes.buffer]);
});
scope.onmessage = async ({ data }) => {
  if (data.kind === "encoded") { const resolve = resolveEncoded; resolveEncoded = undefined; resolve?.(data.bytes); return; }
  try {
    const bytes = new Uint8Array(await data.file.arrayBuffer());
    if (data.kind === "inspect") scope.postMessage({ kind: "info", info: await inspectDocument(bytes) });
    else {
      const result = await compressDocument(bytes, data.target, encode, progress => scope.postMessage({ kind: "progress", progress }));
      scope.postMessage({ kind: "result", result }, result.bytes ? [result.bytes.buffer as ArrayBuffer] : []);
    }
  } catch (error) {
    scope.postMessage({ kind: "error", message: error instanceof Error ? error.message : "Не удалось обработать PDF." });
  }
};
