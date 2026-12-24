import type { Mark, PhotoDoc, Point } from "./document";
import { formatLength } from "./measure";
export const labelOf = (mark: Mark) =>
  mark.kind === "dimension" ? formatLength(mark.value) : mark.text;
export function labelLayout(
  ctx: CanvasRenderingContext2D,
  mark: Mark,
  W: number,
  H: number,
  minFont = 0,
) {
  const f = Math.max(minFont, Math.min(W, H) * 0.045, 9);
  ctx.font = `600 ${f}px Manrope, "Segoe UI", sans-serif`;
  const max = W * 0.85,
    lines: string[] = [];
  let line = "";
  for (const word of labelOf(mark).split(" ")) {
    if (line && ctx.measureText(line + " " + word).width > max) {
      lines.push(line);
      line = "";
    }
    line += (line ? " " : "") + word;
  }
  lines.push(line);
  const textWidth = Math.max(...lines.map((s) => ctx.measureText(s).width));
  const width = Math.min(W, textWidth + f * 0.8),
    height = f * (lines.length * 1.25 + 0.3);
  const cx =
    (mark.kind === "callout" ? mark.b.u : (mark.a.u + mark.b.u) / 2) * W;
  const anchorY = mark.b.v * H;
  const cy =
    mark.kind === "callout"
      ? anchorY >= height + f * 0.5
        ? anchorY - height / 2 - f * 0.5
        : anchorY + height / 2 + f * 0.5
      : Math.min(mark.a.v, mark.b.v) * H - height * 0.75;
  const x = Math.max(width / 2, Math.min(W - width / 2, cx)),
    y = Math.max(height / 2, Math.min(H - height / 2, cy));
  return {
    x,
    y,
    width,
    height,
    lines,
    f,
    fits: textWidth + f * 0.8 <= W && height <= H,
  };
}
export function drawMark(
  ctx: CanvasRenderingContext2D,
  mark: Mark,
  W: number,
  H: number,
  minFont = 0,
) {
  const [a, b] = [mark.a, mark.b].map((p) => [p.u * W, p.v * H]);
  const f = Math.max(minFont, 9, Math.min(W, H) * 0.045),
    angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const stroke = () => {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    const arrow = (p: number[], dir: number) => {
      for (const d of [-0.65, 0.65]) {
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(
          p[0] + Math.cos(dir + d) * f * 0.48,
          p[1] + Math.sin(dir + d) * f * 0.48,
        );
      }
    };
    arrow(a, angle);
    if (mark.kind === "dimension") {
      arrow(b, angle + Math.PI);
      const dx = Math.sin(angle) * f * 0.45;
      const dy = Math.cos(angle) * f * 0.45;
      for (const [x, y] of [a, b]) {
        ctx.moveTo(x - dx, y + dy);
        ctx.lineTo(x + dx, y - dy);
      }
    }
    ctx.stroke();
  };
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = f * 0.16;
  stroke();
  ctx.strokeStyle = mark.kind === "callout" ? "#283bb4" : "#17213b";
  ctx.lineWidth = f * 0.075;
  stroke();
  const { x, y, width, height, lines } = labelLayout(ctx, mark, W, H, minFont);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = mark.kind === "callout" ? "#283bb4" : "#131c32";
  ctx.beginPath();
  ctx.roundRect(x - width / 2, y - height / 2, width, height, f * 0.36);
  ctx.fill();
  ctx.fillStyle = "#fff";
  lines.forEach((s, i) =>
    ctx.fillText(
      s,
      x,
      y + (i - (lines.length - 1) / 2) * f * 1.25,
      width - f * 0.4,
    ),
  );
}
export function drawScene(
  ctx: CanvasRenderingContext2D,
  photo: ImageBitmap,
  doc: PhotoDoc,
  minFont = 0,
): void {
  ctx.drawImage(photo, 0, 0, doc.W, doc.H);
  for (const mark of doc.marks) drawMark(ctx, mark, doc.W, doc.H, minFont);
}
export function handle(
  ctx: CanvasRenderingContext2D,
  [x, y]: [number, number],
) {
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.fillStyle = "#c9f96a";
  ctx.fill();
  ctx.strokeStyle = "#203291";
  ctx.lineWidth = 2;
  ctx.stroke();
}
export function distance(a: Point, b: Point) {
  return Math.hypot(a.u - b.u, a.v - b.v);
}
