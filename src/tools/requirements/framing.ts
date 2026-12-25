import { clamp, cropRect, drawFrame, initialFrame, type Frame, type FrameMode } from "./frame";
import type { Requirements } from "./conditions";
import type { Facts } from "./photo";

type Source = { file: File; facts: Facts };
export function createFraming(root: HTMLElement, changed: () => void) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>("#" + id)!;
  const image = get<HTMLImageElement>("source-image"), area = get<HTMLButtonElement>("crop-area");
  const zoom = get<HTMLInputElement>("zoom"), draft = get<HTMLCanvasElement>("draft");
  const center = get<HTMLButtonElement>("center"), panel = get("framing"), stage = get("crop-stage");
  let frame = initialFrame(), source: Source | undefined, target: Requirements | undefined;
  let url = "", loaded = false, active = false, hasResult = false;
  let drag: { pointer: number; x: number; y: number; startX: number; startY: number; rangeX: number; rangeY: number } | undefined;

  function render() {
    panel.hidden = !source || !target || frame.mode !== "manual";
    const visible = !!source && !!target && active && loaded;
    draft.hidden = !visible || hasResult;
    get("draft-title").hidden = !visible || hasResult;
    if (!source || !target || !visible) return;
    const rect = cropRect(source.facts, target, frame);
    area.style.left = `${rect.x / source.facts.w * 100}%`;
    area.style.top = `${rect.y / source.facts.h * 100}%`;
    area.style.width = `${rect.w / source.facts.w * 100}%`;
    area.style.height = `${rect.h / source.facts.h * 100}%`;
    if (hasResult) return;
    const scale = Math.min(1, 480 / Math.max(target.w, target.h));
    const w = Math.max(1, Math.round(target.w * scale)), h = Math.max(1, Math.round(target.h * scale));
    if (draft.width !== w || draft.height !== h) { draft.width = w; draft.height = h; }
    drawFrame(draft, image, source.facts, target, frame, target.kind === "jpeg");
  }
  function release() {
    loaded = false;
    image.removeAttribute("src");
    if (url) URL.revokeObjectURL(url);
    url = "";
    drag = undefined;
    draft.width = draft.height = 0;
  }
  function reset() {
    frame = { ...initialFrame(), mode: frame.mode };
    zoom.value = "1";
  }
  function move(x: number, y: number) {
    frame.x = clamp(x); frame.y = clamp(y);
    changed();
  }
  area.onkeydown = event => {
    const step = event.shiftKey ? 0.01 : 0.05;
    const offsets: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const offset = offsets[event.key];
    if (offset) move(frame.x + offset[0], frame.y + offset[1]);
    else if (event.key === "Home" || event.key === "End") move(event.key === "Home" ? 0 : 1, event.key === "Home" ? 0 : 1);
    else return;
    event.preventDefault();
  };
  stage.onpointerdown = event => {
    if (!source || !target || area.disabled || drag || event.button !== 0) return;
    const bounds = image.getBoundingClientRect(), rect = cropRect(source.facts, target, frame);
    drag = { pointer: event.pointerId, x: event.clientX, y: event.clientY, startX: frame.x, startY: frame.y,
      rangeX: bounds.width * (1 - rect.w / source.facts.w), rangeY: bounds.height * (1 - rect.h / source.facts.h) };
    stage.setPointerCapture(event.pointerId);
    event.preventDefault();
    area.focus({ preventScroll: true });
  };
  stage.onpointermove = event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    move(drag.startX + (drag.rangeX > 0.5 ? (event.clientX - drag.x) / drag.rangeX : 0),
      drag.startY + (drag.rangeY > 0.5 ? (event.clientY - drag.y) / drag.rangeY : 0));
  };
  stage.onpointerup = event => { if (drag?.pointer === event.pointerId) drag = undefined; };
  stage.onpointercancel = event => {
    if (drag?.pointer !== event.pointerId) return;
    const { startX, startY } = drag; drag = undefined;
    move(startX, startY);
  };
  stage.onlostpointercapture = () => { drag = undefined; };
  zoom.oninput = () => { frame.zoom = Number(zoom.value); changed(); };
  center.onclick = () => { reset(); changed(); };
  image.onload = () => {
    loaded = !!url && image.currentSrc === url;
    render();
  };
  return {
    show(next: Source | undefined, requirements: Requirements | undefined, mode: FrameMode, busy: boolean, enabled: boolean, result: boolean) {
      if (source !== next) { release(); reset(); source = next; }
      frame.mode = mode;
      target = requirements;
      active = enabled;
      hasResult = result;
      area.disabled = zoom.disabled = center.disabled = busy;
      if (source && active && !url) { url = URL.createObjectURL(source.file); image.src = url; }
      render();
    },
    value: () => ({ ...frame }),
    restore(value: Frame) { frame = { ...value }; zoom.value = String(value.zoom); render(); },
    release() { active = false; release(); },
  };
}
