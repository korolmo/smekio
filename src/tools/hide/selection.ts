type Point = { x: number; y: number };
export type Area = Point & { w: number; h: number };

// Use pixel boundaries. Round outwards so a partially selected pixel is covered.
function rectangle(a: Point, b: Point): Area {
  const x = Math.floor(Math.min(a.x, b.x)), y = Math.floor(Math.min(a.y, b.y));
  return { x, y, w: Math.ceil(Math.max(a.x, b.x)) - x, h: Math.ceil(Math.max(a.y, b.y)) - y };
}

export function selection(surface: HTMLElement, commit: (area: Area) => void, change: () => void) {
  const cursor = surface.querySelector<HTMLElement>("#cursor")!;
  const draft = surface.querySelector<HTMLElement>("#draft")!;
  let width = 1, height = 1;
  let anchor: Point | undefined, point = { x: 0, y: 0 };
  let press: { id: number; x: number; y: number; second: boolean } | undefined;

  function clamp(x: number, y: number) {
    return { x: Math.max(0, Math.min(width, x)), y: Math.max(0, Math.min(height, y)) };
  }
  function locate(e: PointerEvent) {
    const box = surface.getBoundingClientRect();
    return clamp((e.clientX - box.left) * width / box.width,
      (e.clientY - box.top) * height / box.height);
  }
  function paint() {
    cursor.hidden = !anchor && !surface.matches(":focus-visible");
    cursor.style.left = point.x / width * 100 + "%";
    cursor.style.top = point.y / height * 100 + "%";
    draft.hidden = !anchor;
    if (anchor) {
      const area = rectangle(anchor, point);
      draft.style.left = area.x / width * 100 + "%";
      draft.style.top = area.y / height * 100 + "%";
      draft.style.width = area.w / width * 100 + "%";
      draft.style.height = area.h / height * 100 + "%";
    }
    change();
  }
  function cancel() {
    const id = press?.id;
    press = anchor = undefined;
    if (id !== undefined && surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
    paint();
  }
  function finish() {
    if (!anchor || anchor.x === point.x || anchor.y === point.y) return paint();
    const area = rectangle(anchor, point);
    anchor = undefined;
    commit(area);
    paint();
  }
  surface.onpointerdown = e => {
    if (!e.isPrimary || press) return cancel();
    if (e.button !== 0 || surface.inert) return;
    surface.setPointerCapture(e.pointerId);
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, second: !!anchor };
    point = locate(e);
    anchor ??= point;
    paint();
  };
  surface.onpointermove = e => {
    if (press?.id !== e.pointerId) return;
    point = locate(e);
    paint();
  };
  surface.onpointerup = e => {
    if (press?.id !== e.pointerId) return;
    const { x, y, second } = press;
    press = undefined;
    point = locate(e);
    if (second || Math.hypot(e.clientX - x, e.clientY - y) >= 3) finish();
    else paint();
  };
  surface.onpointercancel = surface.onlostpointercapture = e => {
    if (press?.id === e.pointerId) cancel();
  };
  surface.onfocus = surface.onblur = paint;
  surface.onkeydown = e => {
    if (press || e.altKey || e.ctrlKey || e.metaKey) return;
    const dx = e.shiftKey ? Math.max(1, Math.round(width / 20)) : 1;
    const dy = e.shiftKey ? Math.max(1, Math.round(height / 20)) : 1;
    const { x, y } = point;
    switch (e.key) {
      case "Home": point = { x: 0, y: 0 }; break;
      case "End": point = { x: width, y: height }; break;
      case "ArrowUp": point = clamp(x, y - dy); break;
      case "ArrowDown": point = clamp(x, y + dy); break;
      case "ArrowLeft": point = clamp(x - dx, y); break;
      case "ArrowRight": point = clamp(x + dx, y); break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (e.repeat) return;
        if (anchor) return finish();
        anchor = point;
        break;
      default: return;
    }
    e.preventDefault();
    paint();
  };
  return {
    cancel,
    get pending() { return !!anchor; },
    get position() { return Math.round(point.x) + ", " + Math.round(point.y) + " px"; },
    reset(w: number, h: number) {
      width = w;
      height = h;
      point = { x: Math.floor(w / 2), y: Math.floor(h / 2) };
      surface.style.setProperty("--ratio", String(w / h));
      cancel();
    },
  };
}
