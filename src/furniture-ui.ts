import {confirmRoom, type Assignments, type Dimensions, type Room} from './confirm';
import type {PhotoDoc} from './document';
import {fit} from './fit';
import {drawDiagram, dimensionText} from './diagram';
import {parseLength, formatLength, numberText, type Unit} from './measure';


const axes = ['Ширина','Глубина','Высота'];
interface Field {input: HTMLInputElement; unit: HTMLSelectElement; source?: HTMLSelectElement}
function read(field: Field, zero=false): number {
  const value=field.input.value.trim();

  return parseLength(value,field.unit.value as Unit,zero).ticks;
}
function makeField(parent: HTMLElement, id: string, title: string, change: ()=>void, zero=false): Field {
  const group=document.createElement('div'); group.className='fit-field';
  const label=document.createElement('label'); label.htmlFor=id;
  label.textContent=title;
  const row=document.createElement('span'); row.className='fit-value';
  const input=document.createElement('input'); input.id=id; input.inputMode='decimal'; input.autocomplete='off';
  const unit=document.createElement('select'); unit.setAttribute('aria-label',title+' — единица');
  for(const name of ['мм','см','м']) unit.add(new Option(name,name));
  unit.value='см';
  const field={input,unit};
  let previous: Unit='см';
  unit.onchange=()=>{
    try {
      const ticks=parseLength(input.value,previous,zero).ticks;
      input.value=numberText({ticks,unit:unit.value as Unit});
    } catch { /* Invalid and empty values remain available for correction. */ }
    previous=unit.value as Unit;
    change();
  };
  input.oninput=change;
  row.append(input,unit); group.append(label,row); parent.append(group);
  return field;
}

export function installFurniture(root: HTMLElement, session: {current:()=>PhotoDoc|undefined;ready:()=>boolean;closePreview:()=>void}) {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector('#'+id) as T;
  const confirmation=el<HTMLDialogElement>('confirmation');
  const calculator=el<HTMLDialogElement>('furniture');
  const next=el<HTMLButtonElement>('confirm-continue');
  const depthHelp=el('depth-help');
  const canvas=el<HTMLCanvasElement>('diagram');
  let source: PhotoDoc|undefined;
  let room: Room|undefined;
  let roomFields: Field[]=[];
  let furnitureFields: Field[]=[];
  let gap: Field;
  let resultVersion=0;
  const validSource=()=>source && session.current()?.id===source.id && session.current()?.revision===source.revision;

  function assignment(field: Field) {
    return field.source?.value ? {id:field.source.value} : {ticks:read(field)};
  }
  function updateConfirmation() {
    room=undefined;
    next.disabled=true;
    let depth=false;
    try { assignment(roomFields[1]); depth=true; } catch {}
    el('depth-warning').hidden=depth;
    el('depth-example').hidden=depth;
    try {
      if(!validSource()) throw new Error('Фото изменилось. Подтвердите замеры заново.');
      room=confirmRoom(source!,roomFields.map(assignment) as Assignments);
      next.disabled=false;
      el('confirm-error').textContent='';
    } catch { el('confirm-error').textContent='Подтвердите положительные значения всех трёх размеров.'; }
  }
  function back() {
    ++resultVersion; room=undefined; source=undefined;
    if(confirmation.open) confirmation.close();
    if(calculator.open) calculator.close();
  }
  for(const dialog of [confirmation,calculator]) dialog.addEventListener('cancel',e=>{e.preventDefault();back();});
  el('confirm-back').onclick=back;
  el('fit-back').onclick=back;
  el('check-furniture').onclick=()=>{
    if(!session.ready()) return;
    source=session.current();
    if(!source) return;
    session.closePreview();
    el('room-fields').replaceChildren();
    roomFields=axes.map((axis,i)=>{
      const field=makeField(el('room-fields'),'room-'+i,axis,updateConfirmation);
      if(i===1) {
        field.input.setAttribute('aria-describedby','depth-hint depth-warning');
        field.input.parentElement!.after(depthHelp);
      }
      const select=document.createElement('select'); select.id='axis-'+i; select.setAttribute('aria-label','Источник: '+axis);
      select.add(new Option('Ввести вручную',''));
      source!.marks.filter(m=>m.kind==='dimension').forEach((m,index)=>{
        select.add(new Option(formatLength(m.value)+' · размер '+(index+1),m.id));
      });
      field.source=select;
      field.input.parentElement!.before(select);
      select.onchange=()=>{
        field.input.disabled=field.unit.disabled=!!select.value;
        const mark=source!.marks.find(m=>m.id===select.value);
        if(mark?.kind==='dimension') field.input.value=numberText({...mark.value,unit:field.unit.value as Unit});
        else field.input.value='';
        updateConfirmation();
      };
      return field;
    });
    furnitureFields.forEach(f=>{f.input.value='';});
    gap.input.value=numberText({ticks:100,unit:gap.unit.value as Unit});
    updateConfirmation();
    confirmation.showModal();
  };
  el('depth-example').onclick=()=>{
    const field=roomFields[1];field.source!.value='';field.input.disabled=field.unit.disabled=false;
    field.input.value=numberText({ticks:5000,unit:field.unit.value as Unit});
    updateConfirmation();
  };
  next.onclick=()=>{
    updateConfirmation();
    if(!room) return;
    el('room-size').textContent=dimensionText(room.dimensions);
    confirmation.close(); calculator.showModal(); updateFit();
  };
  el('room-edit').onclick=()=>{
    ++resultVersion; calculator.close(); updateConfirmation(); confirmation.showModal();
  };
  function updateFit() {
    ++resultVersion;
    el('fit-result').hidden=true;
    el('diagram-status').textContent='';
    try {
      if(!room || !validSource()) throw new Error('Подтвердите размеры ниши заново');
      const furniture=furnitureFields.map(f=>read(f)) as Dimensions;
      const clearance=read(gap,true);
      const result=fit(room,furniture,clearance);
      el('limits').textContent=dimensionText(result.limits);
      el('verdict').textContent={deficit:'Не хватает места',tight:'Впритык',fit:'Помещается по расчёту'}[result.verdict];
      el('remaining').textContent=result.remaining.map((ticks,i)=>axes[i]+': '+(ticks<0?'не хватает ':'остаток ')+formatLength({ticks:Math.abs(ticks),unit:'см'})).join(' · ');
      drawDiagram(canvas.getContext('2d')!,room,furniture,clearance);
      el('fit-error').textContent='';
      el('fit-result').hidden=false;
    } catch(e) { el('fit-error').textContent=e instanceof Error?e.message:'Проверьте размеры'; }
  }
  furnitureFields=axes.map((axis,i)=>makeField(el('furniture-fields'),'furniture-'+i,axis,updateFit));
  gap=makeField(el('gap-field'),'gap','Зазор',updateFit,true);
  el('diagram-save').onclick=()=>{
    const version=resultVersion;
    if(el('fit-result').hidden || !validSource()) return;
    canvas.toBlob(blob=>{
      if(version!==resultVersion || !calculator.open || !validSource()) return;
      if(!blob?.size || blob.type!=='image/png') {el('diagram-status').textContent='Не удалось создать PNG. Повторите.';return;}
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');link.href=url;link.download='smekio-scheme.png';link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      el('diagram-status').textContent='Запрошено скачивание схемы.';
    },'image/png');
  };
  return back;
}
