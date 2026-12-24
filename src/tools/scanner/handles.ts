import { valid, type Quad } from "./geometry";

const names = ["Верхний левый", "Верхний правый", "Нижний правый", "Нижний левый"];
const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

export function handles(surface: HTMLElement, changed: () => void) {
  const buttons = [...surface.querySelectorAll("button")];
  const svg = surface.querySelector("svg")!;
  let points: Quad, width: number, height: number;
  function paint() {
    const w = width - 1, h = height - 1;
    surface.style.width = "min(100%, " + 58 * width / height + "vh)";
    svg.setAttribute("viewBox", [0, 0, w, h].join(" "));
    const shape = points.map(p => p.x + " " + p.y).join("L");
    svg.querySelector("path")!.setAttribute("d", "M0 0H" + w + "V" + h + "H0ZM" + shape + "Z");
    points.forEach(({x, y}, i) => {
      const b = buttons[i];
      b.style.left = x / w * 100 + "%";
      b.style.top = y / h * 100 + "%";
      b.setAttribute("aria-label", names[i] + " угол, " + x + ", " + y);
    });
  }
  buttons.forEach((button, i) => {
    function move(x: number, y: number) {
      const next = points.slice() as Quad;
      next[i] = {
        x: Math.min(width - 1, Math.max(0, Math.round(x))),
        y: Math.min(height - 1, Math.max(0, Math.round(y))),
      };
      if (!valid(next, width, height)) return;
      points[i] = next[i];
      paint();
      changed();
    }
    button.onkeydown = e => {
      const delta = arrows[e.key];
      if (!delta) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      move(points[i].x + step * delta[0], points[i].y + step * delta[1]);
    };
    button.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return;
      const rect = surface.getBoundingClientRect();
      const start = points[i];
      button.setPointerCapture(e.pointerId);
      button.onpointermove = event => {
        if (event.pointerId === e.pointerId && button.hasPointerCapture(e.pointerId))
          move(start.x + (event.clientX - e.clientX) * (width-1) / rect.width,
            start.y + (event.clientY - e.clientY) * (height-1) / rect.height);
      };
      button.onlostpointercapture = () => { button.onpointermove = null; };
    };
  });
  return (q: Quad, w: number, h: number) => {
    points = q;
    width = w;
    height = h;
    paint();
  };
}
