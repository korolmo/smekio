import { expect, test } from "vitest";
import { detect, frame, valid, type Quad } from "../src/tools/scanner/geometry";

function sheet(inside: (x: number, y: number) => boolean) {
  const data = new Uint8ClampedArray(200 * 160 * 4);
  for (let y = 0; y < 160; y++) for (let x = 0; x < 200; x++) {
    const v = inside(x, y) ? 210 + x / 5 : 61;
    data.set([v, v, v, 255], 4 * (y * 200 + x));
  }
  return { data, width: 200, height: 160 } as ImageData;
}

test("лист с тенью и строкой текста даёт четыре угла по часовой стрелке", () => {
  const points = detect(sheet((x,y) =>
    y >= 20 && y <= 140 && x >= 50 - (y-20)/4 && x <= 150 + (y-20)/4 &&
    !(x > 60 && x < 140 && y > 45 && y < 50)));
  expect(points).toEqual([{x:50,y:20},{x:150,y:20},{x:180,y:140},{x:20,y:140}]);
});

test("нет уверенной рамки на пустом фоне, обрезанном листе или паре листов", () => {
  expect(detect(sheet(() => true))).toBeNull();
  expect(detect(sheet((x,y) => x < 155 && y > 20 && y < 130))).toBeNull();
  expect(detect(sheet((x,y) => x > 10 && x < 190 && (x < 95 || x > 105) && y > 20 && y < 140))).toBeNull();
});

test("границы остаются внутри кадра и не могут пересечься или схлопнуться", () => {
  const q = frame(200, 160);
  expect(valid(q, 200, 160)).toBe(true);
  for (const p of [{x:-1,y:0},q[1],{x:170,y:100},{x:201,y:180}])
    expect(valid([p,q[1],q[2],q[3]], 200, 160)).toBe(false);
});

import { rectify, enhance } from "../src/tools/scanner/raster";

test("проекция сохраняет углы и пересечение диагоналей трапеции", async () => {
  const image = sheet(() => true);
  for (let i=0; i<200*160; i++) {
    image.data[i*4] = i%200;
    image.data[i*4+1] = Math.floor(i/200);
  }
  const q: Quad = [{x:60,y:20},{x:140,y:20},{x:180,y:140},{x:20,y:140}];
  const {data,width,height} = await rectify(image,q,new AbortController().signal);
  const at = (x:number,y:number) => [...data.slice((y*width+x)*4,(y*width+x)*4+2)];
  expect(at(0,0)).toEqual([60,20]);
  expect(at(width-1,0)).toEqual([140,20]);
  expect(at(width-1,height-1)).toEqual([180,140]);
  expect(at(0,height-1)).toEqual([20,140]);
  expect(at(Math.floor(width/2),Math.floor(height/2))).toEqual([100,60]);
});

test("улучшение осветляет бумагу, затемняет текст и сохраняет синюю подпись и красную печать", () => {
  const rgba = new Uint8ClampedArray([200,200,200,255, 60,60,60,255, 24,50,175,255, 190,25,42,255]);
  const before = rgba.slice();
  enhance(rgba);
  expect(rgba[0]).toBeGreaterThan(200);
  expect(rgba[4]).toBeLessThan(60);
  expect(rgba.slice(8)).toEqual(before.slice(8));
});

test("весь кадр сохраняет пиксели и отменённая обработка не даёт копии", async () => {
  const input = sheet((x,y)=>x>y);
  const q = frame(200,160);
  const result = await rectify(input,q,new AbortController().signal);
  expect(result.data).toEqual(input.data);
  await expect(rectify(input,q,AbortSignal.abort())).rejects.toMatchObject({name:"AbortError"});
});
