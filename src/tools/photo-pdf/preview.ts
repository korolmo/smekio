import { run } from "../../app/jobs";
import { photo } from "./photo";
import type { Row, Sheet } from "./screen";
export function installPreview(
  root: HTMLElement,
  rows: Row[],
  box: (row: Row) => Sheet,
  sheet: (box: Sheet, content: HTMLElement, scale: number) => HTMLElement,
  copies: () => Map<Row, Blob> | undefined,
  signal: () => AbortSignal,
) {
  function $(s: "#preview"): HTMLDialogElement;
  function $(s: string): HTMLButtonElement;
  function $(s: string): HTMLElement {
    return root.querySelector<HTMLElement>(s)!;
  }
  function release(canvas?: HTMLCanvasElement) {
    if (canvas) canvas.width = canvas.height = 0;
  }
  const preview = $("#preview"),
    view = $("#view");
  let displayed: {
      row: Row;
      canvas?: HTMLCanvasElement;
      img?: HTMLImageElement;
      url?: string;
    } | null = null,
    zoomed = false,
    request = 0,
    previewQueue = Promise.resolve();
  function clearPreview() {
    request++;
    $("#prev").onclick = $("#next").onclick = null;
    displayed?.img?.removeAttribute("src");
    if (displayed?.url) URL.revokeObjectURL(displayed.url);
    release(displayed?.canvas);
    displayed = null;
    view.replaceChildren();
  }
  function drawPreview() {
    if (!displayed) return;
    const { row, canvas, img } = displayed,
      b = box(row);
    const scale = zoomed
      ? (canvas?.width || img!.naturalWidth) / b.w
      : Math.min((view.clientWidth - 12) / b.width, (view.clientHeight - 12) / b.height);
    view.replaceChildren(sheet(b, canvas || img!, scale));
    view.scrollLeft = view.scrollTop = 0;
    $("#zoom").textContent = zoomed ? "Вписать" : "100%";
  }
  function openPreview(row: Row) {
    if (!preview.open) preview.showModal();
    clearPreview();
    const id = request;
    const available = rows.filter((r) => r.state === "ready" && !r.layoutError);
    const index = available.indexOf(row);
    const position = copies() ? index + 1 : rows.indexOf(row) + 1;
    $("#current").textContent =
      "Страница " + position + " из " + (copies() ? available.length : rows.length);
    $("#prev").disabled = index === 0;
    $("#next").disabled = index === available.length - 1;
    $("#prev").onclick = () => openPreview(available[index - 1]);
    $("#next").onclick = () => openPreview(available[index + 1]);
    $("#zoom").disabled = true;
    zoomed = false;
    $("#caption").textContent = "Открываем страницу…";
    previewQueue = previewQueue
      .then(() =>
        run(async () => {
          if (id !== request) return;
          let url, canvas;
          try {
            const blob = copies()?.get(row);
            let img;
            if (blob) {
              img = new Image();
              url = URL.createObjectURL(blob);
              img.alt = "Страница PDF";
              img.src = url;
              await img.decode();
            } else {
              canvas = (await photo(row.file, () => id === request, row.turns)).canvas;
            }
            if (id !== request) return;
            displayed = { row, canvas, img, url };
            $("#caption").textContent =
              (blob ? "Копия в PDF · " : "Предпросмотр · ") + row.file.name;
            $("#zoom").disabled = false;
            drawPreview();
          } catch {
            if (id === request)
              $("#caption").textContent = "Не удалось показать страницу. Откройте её ещё раз.";
          } finally {
            if (id !== request || !displayed) {
              release(canvas);
              if (url) URL.revokeObjectURL(url);
            }
          }
        }, signal()),
      )
      .catch(() => {});
  }
  $("#zoom").onclick = () => {
    zoomed = !zoomed;
    drawPreview();
  };
  $("#close").onclick = () => preview.close();
  preview.onclose = () => {
    if (!preview.open) clearPreview();
  };

  return { openPreview, clearPreview, drawPreview };
}
