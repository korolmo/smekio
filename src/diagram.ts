import type {Dimensions, Room} from './confirm';
import {fit} from './fit';
import {numberText} from './measure';

export const dimensionText = (values: Dimensions) => values.map(ticks=>numberText({ticks,unit:'см'})).join(' × ')+' см';

export function drawDiagram(ctx: CanvasRenderingContext2D, room: Room, furniture: Dimensions, gap: number): void {
  const {width,height}=ctx.canvas;
  const scale=width/640;
  ctx.save();
  ctx.scale(scale,scale);
  ctx.fillStyle='#fff'; ctx.fillRect(0,0,640,height/scale);
  ctx.font='bold 20px sans-serif'; ctx.fillStyle='#142241';
  const result=fit(room,furniture,gap);
  ctx.fillText('Ниша: '+dimensionText(room.dimensions),20,30,600);
  ctx.fillText('Мебель: '+dimensionText(furniture),20,58,600);
  ctx.font='17px sans-serif';
  ctx.fillText('Пределы: '+dimensionText(result.limits),20,84,600);
  for(const [axis,title,top] of [[2,'Вид спереди',108],[1,'Вид сверху',425]] as const){
    const [w,h]=[room.dimensions[0],room.dimensions[axis]];
    const [fw,fh]=[furniture[0],furniture[axis]];
    const s=Math.min(560/Math.max(w,fw),245/Math.max(h,fh));
    const baseline=top+275;
    ctx.fillStyle='#142241'; ctx.font='bold 19px sans-serif'; ctx.fillText(title,20,top+20);
    const y=axis===2?baseline-h*s:top+30+(245-h*s)/2;
    const fy=axis===2?baseline-fh*s:top+30+(245-fh*s)/2;
    ctx.fillStyle='#e7edf5'; ctx.fillRect(320-w*s/2,y,w*s,h*s);
    ctx.strokeStyle='#526681'; ctx.lineWidth=2; ctx.strokeRect(320-w*s/2,y,w*s,h*s);
    ctx.fillStyle=result.verdict==='deficit'?'#f5c5b6':'#b9e6d3';
    ctx.fillRect(320-fw*s/2,fy,fw*s,fh*s);
    ctx.strokeStyle='#316b5b'; ctx.strokeRect(320-fw*s/2,fy,fw*s,fh*s);
    ctx.fillStyle='#142241'; ctx.font='16px sans-serif';
    ctx.fillText('Ниша '+[w,h].map(ticks=>numberText({ticks,unit:'см'})).join(' × ')+' см',20,top+302,300);
    ctx.fillText('Мебель '+[fw,fh].map(ticks=>numberText({ticks,unit:'см'})).join(' × ')+' см',330,top+302,290);
  }
  ctx.fillStyle='#142241';ctx.font='16px sans-serif';
  ctx.fillText('Проверьте двери, открывание ящиков и монтаж.',20,785,600);
  ctx.restore();
}

