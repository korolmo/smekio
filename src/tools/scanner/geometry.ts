export type Point = { x: number; y: number };
export type Quad = [Point, Point, Point, Point];

export function frame(w: number, h: number): Quad {
  return [{ x: 0, y: 0 }, { x: w - 1, y: 0 }, { x: w - 1, y: h - 1 }, { x: 0, y: h - 1 }];
}

function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

export function valid(q: Quad, w: number, h: number) {
  return q.every((a, i) => {
    const b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    return a.x >= 0 && a.x < w && a.y >= 0 && a.y < h &&
      Math.hypot(a.x - b.x, a.y - b.y) >= 1 && cross(a, b, c) >= 1;
  });
}

// Строим выпуклую оболочку крайних пикселей строк и убираем вершины с наименьшей потерей площади.
function corners(points: Point[]): Quad | null {
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  function chain(list: Point[]) {
    const side: Point[] = [];
    for (const p of list) {
      while (side.length > 1 && cross(side.at(-2)!, side.at(-1)!, p) <= 0) side.pop();
      side.push(p);
    }
    side.pop();
    return side;
  }
  const hull = [...chain(points), ...chain(points.reverse())];
  if (hull.length < 4) return null;
  let lost = 0;
  while (hull.length > 4) {
    const areas = hull.map((p, i) => cross(hull.at(i - 1)!, p, hull[(i + 1) % hull.length]));
    const min = Math.min(...areas);
    lost += min / 2;
    hull.splice(areas.indexOf(min), 1);
  }
  const first = hull.reduce((a, b) => a.x + a.y <= b.x + b.y ? a : b);
  while (hull[0] !== first) hull.push(hull.shift()!);
  const [a, b, c, d] = hull;
  const area = (cross(a, b, c) + cross(a, c, d)) / 2;
  return lost > area * 0.06 ? null : [a, b, c, d];
}

// Вход — уменьшенный кадр. Ищем сплошную светлую бумагу на более тёмном фоне.
export function detect({ width: w, height: h, data }: ImageData): Quad | null {
  const size = w * h, light = new Uint8Array(size);
  const border: number[] = [];
  let peak = 0;
  for (let i = 0; i < size; i++) {
    const k = i * 4;
    light[i] = (data[k] * 3 + data[k + 1] * 6 + data[k + 2]) / 10;
    if (i < w || i >= size - w || i % w === 0 || i % w === w - 1) border.push(light[i]);
    peak = Math.max(peak, light[i]);
  }
  const background = border.sort((a,b) => a - b)[Math.floor(border.length / 2)];
  if (peak - background < 32) return null;
  const threshold = background + (peak - background) * 0.45;
  const queue = new Int32Array(size);
  let result: Quad | null = null;
  for (let i = 0; i < size; i++) {
    if (light[i] < threshold) continue;
    let count = 0;
    function add(index: number) {
      if (light[index] >= threshold) {
        queue[count++] = index;
        light[index] = 0;
      }
    }
    add(i);
    for (let j = 0; j < count; j++) {
      const k = queue[j];
      if (k % w) add(k - 1);
      if (k % w < w - 1) add(k + 1);
      add(k - w);
      add(k + w);
    }
    if (count < size * 0.08) continue;
    const left = new Int32Array(h).fill(w), right = new Int32Array(h).fill(-1);
    for (let j = 0; j < count; j++) {
      const x = queue[j] % w, y = Math.floor(queue[j] / w);
      if (!x || x === w - 1 || !y || y === h - 1) return null;
      left[y] = Math.min(left[y], x);
      right[y] = Math.max(right[y], x);
    }
    const ends: Point[] = [];
    for (let y = 0; y < h; y++)
      if (right[y] >= 0) ends.push({ x: left[y], y }, { x: right[y], y });
    const q = corners(ends);
    if (!q || !valid(q, w, h)) continue;
    const [a, b, c, d] = q;
    const area = (cross(a, b, c) + cross(a, c, d)) / 2;
    if (count < area * 0.55) continue;
    if (result) return null;
    result = q;
  }
  return result;
}
