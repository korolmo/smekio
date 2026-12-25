import { inspectImage } from "../../media/inspect";
import { encode, read } from "../../media/raster";
import type { Requirements } from "./conditions";
import { drawFrame, type Frame } from "./frame";

export type Facts = Awaited<ReturnType<typeof inspectImage>> & { bytes: number; alpha?: boolean };
export async function inspectSource(file: File, signal: AbortSignal): Promise<Facts> {
  const source = await read(file, () => !signal.aborted);
  try {
    signal.throwIfAborted();
    return { kind: source.kind, w: source.w, h: source.h, bytes: file.size, alpha: source.alpha };
  } finally { source.canvas.width = source.canvas.height = 0; }
}
export async function inspect(blob: Blob): Promise<Facts> {
  const facts = await inspectImage(blob);
  const image = await createImageBitmap(blob, { imageOrientation: "from-image" });
  try {
    if (image.width !== facts.w || image.height !== facts.h) throw Error("Не удалось проверить ориентацию фото.");
    return { ...facts, bytes: blob.size };
  } finally { image.close(); }
}
export function matches(facts: Facts, target: Requirements) {
  return [facts.kind === target.kind, facts.w === target.w, facts.h === target.h, facts.bytes <= target.kb * 1000];
}
export async function prepare(file: File, source: Facts, target: Requirements, frame: Frame, signal: AbortSignal) {
  if (frame.mode === "crop" && matches(source, target).every(Boolean)) return file;
  const canvas = document.createElement("canvas");
  canvas.width = target.w;
  canvas.height = target.h;
  try {
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      signal.throwIfAborted();
      drawFrame(canvas, image, source, target, frame, target.kind === "jpeg");
    } finally { image.close(); }
    const attempt = async (q?: number) => {
      signal.throwIfAborted();
      return encode(canvas, "image/" + target.kind, q, signal);
    };
    if (target.kind === "png") return await attempt();
    const limit = target.kb * 1000;
    let best = await attempt(0.05);
    if (best.size > limit) return best;
    let left = 5, right = 97;
    while (left < right) {
      const quality = Math.ceil((left + right) / 2);
      const candidate = await attempt(quality / 100);
      if (candidate.size <= limit) { best = candidate; left = quality; }
      else right = quality - 1;
    }
    return best;
  } finally { canvas.width = canvas.height = 0; }
}
