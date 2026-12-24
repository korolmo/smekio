import {expect, test} from 'vitest';
import {fit} from '../src/fit';
import {confirmRoom} from '../src/confirm';
import {parseLength} from '../src/measure';
import {createDocument, addDimension} from '../src/document';
const doc = addDimension(createDocument(100,100),{u:0,v:0},{u:1,v:1},parseLength('94','см'));
const room = (depth=5100) => confirmRoom(doc,[{id:doc.marks[0].id},{ticks:depth},{ticks:15000}]);
test('confirmed arbitrary depth and exact limits',()=>{
  expect(fit(room(),[9000,4400,8000],100).limits).toEqual([9200,4900,14900]);
});
test('boundary and deficits',()=>{
  expect(fit(room(5000),[9300,4400,8000],100).remaining).toEqual([-100,400,6900]);
  expect(fit(room(5000),[9200,4400,8000],100).verdict).toBe('tight');
  expect(fit(room(4550),[9300,4400,8000],100).remaining).toEqual([-100,-50,6900]);
  expect(fit(room(),[9400,5100,15000],0).verdict).toBe('tight');
  for(const gap of [-1,2550,10000]) expect(()=>fit(room(),[9000,4400,8000],gap)).toThrow();
  expect(()=>fit(room(),[0,4400,8000],100)).toThrow();
  expect(()=>confirmRoom(doc,[{id:'missing'},{ticks:5000},{ticks:15000}])).toThrow();
});
import {drawDiagram} from '../src/diagram';
test('both views use uniform scale, centered width and a common floor',()=>{
  const rectangles: number[][]=[];
  const context = {
    canvas:{width:640,height:800},
    save(){},restore(){},scale(){},fillText(){},strokeRect(){},
    fillRect(...rect:number[]){rectangles.push(rect);}
  } as unknown as CanvasRenderingContext2D;
  drawDiagram(context,room(5000),[9300,4400,8000],100);
  const [,front,frontFurniture,top,topFurniture]=rectangles;
  expect(front[2]/front[3]).toBeCloseTo(94/150);
  expect(frontFurniture[2]/frontFurniture[3]).toBeCloseTo(93/80);
  expect(top[2]/top[3]).toBeCloseTo(94/50);
  expect(topFurniture[2]/topFurniture[3]).toBeCloseTo(93/44);
  expect(front[1]+front[3]).toBeCloseTo(frontFurniture[1]+frontFurniture[3]);
  for(const [x,y,w,h] of rectangles.slice(1)){
    expect(x+w/2).toBeCloseTo(320);
    expect(y).toBeGreaterThan(0);
    expect(x).toBeGreaterThan(0);
    expect(y+h).toBeLessThan(800);
    expect(x+w).toBeLessThan(640);
  }
  rectangles.length=0;
  drawDiagram(context,room(5000),[20000,12000,18000],100);
  for(const [x,y,w,h] of rectangles.slice(1)){
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(x+w).toBeLessThanOrEqual(640);
    expect(y+h).toBeLessThanOrEqual(800);
  }
});
test('control examples and precise units',()=>{
  expect(fit(room(5000),[9000,4400,8000],100).limits).toEqual([9200,4800,14900]);
  expect(fit({...room(),dimensions:[9600,5000,9000]},[9000,4400,8000],100).limits).toEqual([9400,4800,8900]);
  expect(parseLength('45,5','см').ticks).toBe(4550);
  expect(parseLength('0,455','м').ticks).toBe(4550);
  expect(parseLength('455','мм').ticks).toBe(4550);
  expect(parseLength('0','см',true).ticks).toBe(0);
  for(const raw of ['','-1','abc','0','0,001','9007199254740991']) expect(()=>parseLength(raw,'см')).toThrow();
});
