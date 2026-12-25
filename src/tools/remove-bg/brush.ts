import { draw } from "../../media/raster";

type Point = { x: number; y: number };
type Stroke = { path: Path2D; diameter: number; restore: boolean };

// Edits are paths in the preview's intrinsic coordinates, not copies of full-size photos.
export function setupBrush(root: HTMLElement, canvas: HTMLCanvasElement, repaint: () => void) {
  const button = (id: string) => root.querySelector<HTMLButtonElement>("#" + id)!;
  const toggle = button("brush"), undo = button("undo-brush"), erase = button("erase"), restore = button("restore");
  const controls = root.querySelector<HTMLElement>("#brush-controls")!;
  const size = root.querySelector<HTMLInputElement>("#brush-size")!;
  let editing = false, recovering = false, enabled = false;
  let strokes: Stroke[] = [], active: { pointer: number; stroke: Stroke } | undefined;
  let cursor: Point | undefined, layer: HTMLCanvasElement | undefined;
  let frame = 0;
  function schedulePreview() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; repaint(); });
  }
  const diameter = () => Math.min(canvas.width, canvas.height) * Number(size.value) / 100;
  const point = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: (event.clientX - box.left) * canvas.width / box.width, y: (event.clientY - box.top) * canvas.height / box.height };
  };
  function update() {
    toggle.setAttribute("aria-expanded", String(editing));
    toggle.textContent = editing ? "Завершить правку" : "Подправить края";
    controls.hidden = !editing;
    erase.setAttribute("aria-pressed", String(!recovering));
    restore.setAttribute("aria-pressed", String(recovering));
    undo.disabled = !enabled || !strokes.length;
    canvas.style.touchAction = editing ? "none" : "auto";
    canvas.style.cursor = editing ? "crosshair" : "";
    canvas.tabIndex = enabled && editing ? 0 : -1;
    canvas.setAttribute("role", editing ? "application" : "img");
    if (editing) canvas.setAttribute("aria-describedby", "brush-help");
    else canvas.removeAttribute("aria-describedby");
  }
  function paint(ctx: CanvasRenderingContext2D, stroke: Stroke) {
    ctx.globalCompositeOperation = stroke.restore ? "source-over" : "destination-out";
    ctx.lineWidth = stroke.diameter;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.stroke(stroke.path);
  }
  function mask(base: HTMLCanvasElement) {
    if (!active && !strokes.length) return base;
    if (!layer) {
      layer = draw(base, canvas.width, canvas.height);
      const ctx = layer.getContext("2d")!;
      for (const stroke of strokes) paint(ctx, stroke);
    }
    if (active) {
      // Draw a live stroke once over the committed mask, without building up opacity on each move.
      const draft = activeCanvas;
      if (draft.width !== layer.width || draft.height !== layer.height) {
        draft.width = layer.width; draft.height = layer.height;
      }
      const ctx = draft.getContext("2d")!;
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(layer, 0, 0);
      paint(ctx, active.stroke);
      return draft;
    }
    return layer;
  }
  const activeCanvas = document.createElement("canvas");
  function start(p: Point, pointer: number) {
    const path = new Path2D();
    path.moveTo(p.x, p.y);
    path.lineTo(p.x + 0.01, p.y);
    active = { pointer, stroke: { path, diameter: diameter(), restore: recovering } };
    cursor = p;
  }
  function end(commit: boolean) {
    if (!active) return;
    if (commit) {
      strokes.push(active.stroke);
      if (layer) paint(layer.getContext("2d")!, active.stroke);
    }
    active = undefined;
    cursor = undefined;
    repaint();
  }
  function close() {
    cancelAnimationFrame(frame);
    frame = 0;
    active = cursor = undefined;
    layer = undefined;
    activeCanvas.width = activeCanvas.height = 0;
    editing = false;
    update();
  }
  toggle.onclick = () => {
    if (editing) close();
    else { editing = true; cursor = undefined; }
    repaint();
    if (editing) canvas.focus({ preventScroll: true });
  };
  erase.onclick = restore.onclick = event => { recovering = event.currentTarget === restore; update(); };
  undo.onclick = () => { strokes.pop(); layer = cursor = undefined; repaint(); };
  size.oninput = () => { cursor ??= { x: canvas.width / 2, y: canvas.height / 2 }; repaint(); };
  canvas.onpointerdown = event => {
    if (!editing || !enabled || active || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    start(point(event), event.pointerId);
    repaint();
  };
  canvas.onpointermove = event => {
    if (!editing || !enabled || (active && active.pointer !== event.pointerId)) return;
    cursor = point(event);
    active?.stroke.path.lineTo(cursor.x, cursor.y);
    schedulePreview();
  };
  canvas.onpointerleave = () => { if (!active && cursor) { cursor = undefined; repaint(); } };
  canvas.onpointerup = event => {
    if (active?.pointer !== event.pointerId) return;
    const p = point(event);
    active.stroke.path.lineTo(p.x, p.y);
    end(true);
  };
  canvas.onlostpointercapture = canvas.onpointercancel = event => {
    if (active?.pointer === event.pointerId) end(false);
  };
  canvas.onkeydown = event => {
    if (!editing || !enabled || active) return;
    const step = event.shiftKey ? 1 : Math.max(1, diameter() / 3);
    const p = cursor ?? { x: canvas.width / 2, y: canvas.height / 2 };
    switch (event.key) {
      case "Home": p.x = p.y = 0; break;
      case "ArrowLeft": p.x -= step; break;
      case "ArrowRight": p.x += step; break;
      case "ArrowUp": p.y -= step; break;
      case "ArrowDown": p.y += step; break;
      case " ": case "Enter": event.preventDefault(); start(p, -1); end(true); cursor = p; repaint(); return;
      default: return;
    }
    event.preventDefault();
    cursor = { x: Math.max(0, Math.min(canvas.width, p.x)), y: Math.max(0, Math.min(canvas.height, p.y)) };
    repaint();
  };
  return {
    mask, close,
    refresh(available: boolean) { enabled = available; update(); },
    canDiscard: () => !strokes.length || confirm("Удалить ручные правки контура?"),
    reset() { strokes = []; recovering = false; size.value = size.defaultValue; close(); },
    mark() {
      if (!cursor || !editing) return;
      const ctx = canvas.getContext("2d")!;
      const pixel = canvas.width / Math.max(1, canvas.getBoundingClientRect().width);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cursor.x, cursor.y, diameter() / 2, 0, 2 * Math.PI);
      ctx.lineWidth = 3 * pixel; ctx.strokeStyle = "#182034"; ctx.stroke();
      ctx.lineWidth = 1.5 * pixel; ctx.strokeStyle = "white"; ctx.stroke();
      ctx.restore();
    },
  };
}
