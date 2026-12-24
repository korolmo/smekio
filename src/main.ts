import { show } from "./app/shell";
const ready = show();
if (import.meta.env.DEV && window.parent !== window && location.hostname === "127.0.0.1") {
  Object.assign(window, {
    async openCompressedPhoto(blob: Blob, name: string, signal: AbortSignal) {
      const screen = await ready;
      if (signal.aborted || !screen || typeof screen.legacyOpen !== "function") return;
      await screen.legacyOpen(blob, name, signal);
    },
  });
}
