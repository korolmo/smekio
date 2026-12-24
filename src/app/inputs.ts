export function bindInputs(
  root: HTMLElement,
  receive: (files: File[]) => void,
  signal: AbortSignal,
) {
  const drop = root.querySelector<HTMLElement>("#drop")!;
  document.addEventListener(
    "paste",
    (e) => {
      if (root.inert || root.parentElement?.inert || root.querySelector("dialog[open]")) return;
      if (e.clipboardData?.files.length) {
        e.preventDefault();
        receive(Array.from(e.clipboardData.files));
      }
    },
    { signal },
  );
  document.addEventListener(
    "dragover",
    (e) => {
      e.preventDefault();
      drop.classList.add("over");
    },
    { signal },
  );
  document.addEventListener(
    "dragleave",
    (e) => {
      if (!e.relatedTarget) drop.classList.remove("over");
    },
    { signal },
  );
  document.addEventListener(
    "drop",
    (e) => {
      e.preventDefault();
      drop.classList.remove("over");
      if (!root.parentElement?.inert && !root.querySelector("dialog[open]") && e.dataTransfer)
        receive(Array.from(e.dataTransfer.files));
    },
    { signal },
  );
}
