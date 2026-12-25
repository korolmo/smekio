export function installComparison(root: HTMLElement, result: () => { source: Blob; copy: Blob; pages: number } | undefined) {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const dialog = $<HTMLDialogElement>("comparison"), number = $<HTMLInputElement>("page-number"),
    before = $("before"), after = $("after"), status = $("compare-status"), detail = $<HTMLButtonElement>("detail");
  let pageNumber = 1, detailed = false, job: AbortController | undefined;
  function release(pane: HTMLElement) {
    for (const canvas of pane.querySelectorAll("canvas")) canvas.width = canvas.height = 0;
    pane.replaceChildren();
  }
  function stop() { job?.abort(); job = undefined; release(before); release(after); }
  function close() { stop(); if (dialog.open) dialog.close(); }
  async function draw() {
    const output = result();
    if (!output || !dialog.open) return;
    stop();
    const active = job = new AbortController();
    const page = pageNumber, longSide = detailed ? 2000 : 800;
    number.value = String(page); number.max = String(output.pages);
    $<HTMLButtonElement>("prev").disabled = page === 1;
    $<HTMLButtonElement>("next").disabled = page === output.pages;
    dialog.dataset.detail = String(detailed);
    $("detail-label").textContent = detailed ? "Вписать страницу" : "Увеличить детали";
    $("detail-short").textContent = detailed ? "Вписать" : "Детали";
    detail.setAttribute("aria-label", detailed ? "Вписать страницу" : "Увеличить детали");
    detail.setAttribute("aria-pressed", String(detailed));
    status.textContent = `Открываем страницу ${page} из ${output.pages}…`;
    try {
      const { openThumbnails } = await import("../document-pdf/thumbnails");
      for (const [file, pane, label] of [[output.source, before, "До сжатия"], [output.copy, after, "После сжатия"]] as const) {
        active.signal.throwIfAborted();
        const local = new AbortController();
        const abort = () => local.abort();
        active.signal.addEventListener("abort", abort, { once: true });
        const canvas = document.createElement("canvas");
        try {
          const renderer = await openThumbnails(file, local.signal);
          await renderer.render(page, 0, canvas, local.signal, longSide);
          active.signal.throwIfAborted();
          canvas.setAttribute("aria-label", `${label}, страница ${page}`);
          pane.append(canvas);
        } finally {
          active.signal.removeEventListener("abort", abort);
          local.abort();
          if (!canvas.isConnected) canvas.width = canvas.height = 0;
        }
      }
      if (job === active) status.textContent = `Страница ${page} из ${output.pages}. ${detailed ? "Прокручивайте до нужного участка." : "Единый масштаб для сравнения."}`;
    } catch {
      if (job === active) { release(before); release(after); status.textContent = "Не удалось показать страницу. Выберите другую страницу или повторите просмотр."; }
    }
  }
  function select(value: number) {
    const output = result();
    if (!output) return;
    pageNumber = Number.isInteger(value) ? Math.min(output.pages, Math.max(1, value)) : pageNumber;
    void draw();
  }
  $("prev").onclick = () => select(pageNumber - 1);
  $("next").onclick = () => select(pageNumber + 1);
  number.onchange = () => select(Number(number.value));
  detail.onclick = () => { detailed = !detailed; void draw(); };
  $("compare-close").onclick = close;
  dialog.onclose = () => { if (!dialog.open) stop(); };
  function sync(from: HTMLElement, to: HTMLElement) {
    if (Math.abs(to.scrollLeft - from.scrollLeft) > 1) to.scrollLeft = from.scrollLeft;
    if (Math.abs(to.scrollTop - from.scrollTop) > 1) to.scrollTop = from.scrollTop;
  }
  before.onscroll = () => sync(before, after);
  after.onscroll = () => sync(after, before);
  return { open() { if (!result()) return; pageNumber = 1; detailed = false; dialog.showModal(); void draw(); }, close };
}
