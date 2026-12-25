import type { ImageRef } from "../../app/session";
import { Codec, type Options, type Result } from "./codec";
import { derive } from "../../app/session";
export function compressedCopy(parent: ImageRef, blob: Blob, kind: string) {
  const name = parent.name.replace(/\.[^.]*$/, "") + "-копия." + (kind === "jpeg" ? "jpg" : kind);
  return derive(parent, blob, name, "compressed");
}
export type State = "waiting" | "working" | "ready" | "error" | "cancelled";
export type Row = {
  input: ImageRef;
  state: State;
  detail: string;
  output?: Result & { ref: ImageRef; kind: string };
  selected: boolean;
  matte?: string;
};
export function summary(states: State[]) {
  const ready = states.filter((s) => s === "ready").length;
  const retry = states.filter((s) => s === "cancelled" || s === "error").length;
  return { ready, retry, finished: ready + retry };
}
export async function compressRow(
  row: Row,
  settings: Options,
  format: string,
  accepted: boolean,
  valid: () => boolean,
) {
  const file = row.input.original,
    source = await Codec.read(file, valid);
  try {
    if (!valid()) return;
    const kind = format || source.kind,
      opt = { ...settings, kind, lossy: kind === "png" && settings.lossy };
    if (kind === "jpeg" && source.alpha && !accepted) {
      row.matte = settings.color;
      throw Error(
        "Для JPG подтвердите замену прозрачности выбранным фоном. Предпросмотр — в подробностях.",
      );
    }
    const result = await Codec.compress(source, opt, valid);
    if (!valid()) return;
    if (opt.mode === "limit" && !Codec.fits(result.blob, opt.limit))
      throw Error(
        "Лимит превышен на " +
          (result.blob.size - opt.limit) +
          " байт. Измените лимит, формат или режим и повторите.",
      );
    const ref = compressedCopy(row.input, result.blob, kind);
    return { ...result, kind, ref };
  } finally {
    source.canvas.width = source.canvas.height = 0;
  }
}
