import type { Point } from "./document";
export interface View {
  W: number;
  H: number;
  C: number;
  D: number;
  zoom: number;
  pan: [number, number];
}
export function geometry(v: View) {
  const s = Math.min(v.C / v.W, v.D / v.H) * v.zoom;
  return {
    s,
    x: (v.C - v.W * s) / 2 + v.pan[0],
    y: (v.D - v.H * s) / 2 + v.pan[1],
  };
}
export function toScreen(p: Point, v: View): [number, number] {
  const { s, x, y } = geometry(v);
  return [x + p.u * v.W * s, y + p.v * v.H * s];
}
export function toPhoto(
  x: number,
  y: number,
  v: View,
  clamp = false,
): Point | null {
  const g = geometry(v);
  const u = (x - g.x) / (v.W * g.s),
    w = (y - g.y) / (v.H * g.s);
  if (!clamp && (u < 0 || u > 1 || w < 0 || w > 1)) return null;
  return { u: Math.max(0, Math.min(1, u)), v: Math.max(0, Math.min(1, w)) };
}
export function clampPan(view: View): View {
  const { s } = geometry(view);
  const [x, y] = view.pan;
  return {
    ...view,
    pan: [
      Math.max((-s * view.W) / 2, Math.min((s * view.W) / 2, x)),
      Math.max((-s * view.H) / 2, Math.min((s * view.H) / 2, y)),
    ],
  };
}
export function centerAt(view: View, p: Point, x: number, y: number): View {
  const next = { ...view, pan: [0, 0] as [number, number] };
  const screen = toScreen(p, next);
  next.pan = [x - screen[0], y - screen[1]];
  return clampPan(next);
}
