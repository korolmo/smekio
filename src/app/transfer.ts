import type { ImageRef } from "./session";
export type Handoff =
  | { to: "resize" | "hide"; image: ImageRef }
  | { to: "measure"; image: ImageRef }
  | { to: "compress"; image: ImageRef }
  | { to: "photo-pdf"; images: readonly [ImageRef, ...ImageRef[]] };
export type Outcome = "accepted" | "cancelled" | "invalid" | "stale";
export type Send = (input: Handoff, signal: AbortSignal) => Promise<Outcome>;
export type Receiver = (input: Handoff, signal: AbortSignal) => Promise<Outcome>;
