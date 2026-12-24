const $=s=>document.querySelector(s)
const rows=[],file=$('#file'),save=$('#save'),build=$('#build'),statusBox=$('#status')
let task=null,output=null,fox=true
$('#standalone').hidden=window!==parent
$('#settings').open=matchMedia('(min-width:801px)').matches
function preferences(){
 try{
  fox=localStorage.getItem('smekio-demo-fox')!=='false'
  $('#theme').value=JSON.parse(localStorage.getItem('smekio-demo-theme'))||'light dark'
 }catch{}
 document.documentElement.style.colorScheme=$('#theme').value
 $('.fox').hidden=$('.portrait').hidden=!fox
}
preferences()
window.addEventListener('storage',preferences)
$('#theme').onchange=()=>{
 document.documentElement.style.colorScheme=$('#theme').value
 try{localStorage.setItem('smekio-demo-theme',JSON.stringify($('#theme').value))}catch{}
}
const options=()=>({format:$('#format').value,orientation:$('#orientation').value,margin:Number($('#margin').value)})
function box(row){
 const {width:w,height:h}=row.source
 return row.turns%2?Pdf.layout(h,w,options()):Pdf.layout(w,h,options())
}
function label(n){
 return n+' '+(n%100>=11&&n%100<=14?'страниц':n%10===1?'страница':[2,3,4].includes(n%10)?'страницы':'страниц')
}
function release(canvas){if(canvas)canvas.width=canvas.height=0}
function resetResult(){
 if(output)URL.revokeObjectURL(output.url)
 output=null
 save.removeAttribute('href')
 $('#result').hidden=true
 $('#size').textContent=''
 delete $('#size').dataset.bytes
 $('#error').hidden=true
 statusBox.textContent=''
}
function problem(message){
 $('#error').textContent=message
 $('#error').hidden=false
}
function sheet(b,content,scale,turns=0){
 const paper=document.createElement('span')
 paper.className='sheet'
 paper.style.width=b.width*scale+'px';paper.style.height=b.height*scale+'px'
 const w=turns%2?b.h:b.w,h=turns%2?b.w:b.h
 Object.assign(content.style,{width:w*scale+'px',height:h*scale+'px',left:'50%',top:'50%',
  transform:'translate(-50%, -50%) rotate('+turns*90+'deg)'})
 paper.append(content)
 return paper
}
function controls(){
 const opt=options(),isPhoto=opt.format==='photo'
 $('#paper').hidden=isPhoto
 $('#summary').textContent=isPhoto?'По фото · Без полей':'A4 · '+$('#orientation').selectedOptions[0].text+' · '+$('#margin').selectedOptions[0].text
 $('#note').textContent=isPhoto?'Лист повторяет пропорции снимка. Длинная сторона — 297 мм.':'Фото поместится целиком. По краям может остаться свободное место.'
 const n=rows.length
 $('#count').textContent=label(n)
 $('#list').hidden=!n;$('#drop').hidden=!!n
 const transparent=rows.flatMap((r,i)=>r.source?.alpha&&r.state==='ready'?[i+1]:[])
 $('#matte').hidden=!transparent.length
 $('#alpha').textContent='Прозрачные участки на белом листе. Страницы — '+transparent.join(', ')+'.'
 const ready=rows.filter(r=>r.state==='ready').length
 const waiting=rows.some(r=>r.state==='waiting')
 const blocked=rows.some(r=>r.layoutError)
 for(const target of ['#add','#clear','#options','#accept','#choose'])$(target).disabled=!!task
 $('#resume').hidden=!!task||!waiting
 $('#cancel').hidden=$('#progress').hidden=!task
 $('#cancel').disabled=!!task?.cancelled
 build.hidden=!!task||waiting||!!output
 build.disabled=!!task||waiting||blocked||!ready||!!(transparent.length&&!$('#accept').checked)
 build.textContent=ready&&ready<n?'Собрать из '+ready+' фото':'Собрать PDF'
 if(output)statusBox.textContent=''
 else if(!task){
  statusBox.textContent=waiting?'Проверка остановлена. Список сохранён.':blocked?'Выберите A4 для узких снимков.':
   ready<n?'Готово '+ready+' из '+n+'. Проверьте файлы с ошибками.':''
 }
}
function action(text,i,handler,disabled=false){
 const button=document.createElement('button')
 button.className='soft';button.textContent=text
 button.setAttribute('aria-label',text+', страница '+(i+1))
 button.disabled=!!task||disabled;button.onclick=handler
 return button
}
function paint(row,i){
 const li=row.li,number=i+1
 li.dataset.state=row.state
 const thumb=action('Посмотреть',i,()=>openPreview(row),row.state!=='ready')
 thumb.className='thumb'
 const name=document.createElement('div'),heading=document.createElement('b'),info=document.createElement('p')
 name.className='name';heading.textContent=number+'. '+row.file.name
 name.append(heading,info)
 thumb.textContent=String(number)
 const actions=document.createElement('div')
 actions.className='actions'
 row.layoutError=false
 if(row.state==='ready'){
  try{
   const b=box(row)
   thumb.replaceChildren(sheet(b,row.source.canvas,Math.min(66/b.width,84/b.height),row.turns))
   info.textContent=(b.width>b.height?'Альбомная':b.width===b.height?'Квадратная':'Книжная')+(row.source.alpha?' · Белый фон':'')
  }catch(e){row.layoutError=true;thumb.disabled=true;info.textContent=e.message}
  actions.append(action('Повернуть',i,()=>{
   resetResult();row.turns=(row.turns+1)%4
   paint(row,i);controls();row.li.querySelector('.actions button').focus()
   announce('Страница '+number+', поворот '+row.turns*90+'°')
  }))
 }else{
  info.textContent=row.message||'Ожидает проверки'
  if(row.state==='error')actions.append(action('Повторить',i,()=>prepare([row])))
 }
 for(const delta of [-1,1])actions.append(action(delta===-1?'Выше':'Ниже',i,()=>{
  resetResult()
  rows.splice(i,1);rows.splice(i+delta,0,row)
  refresh()
  const buttons=li.querySelectorAll('.actions button')
  const button=buttons[buttons.length-(delta===-1?3:2)]
  const focus=button.disabled?li.querySelector('.actions button:enabled'):button
  focus.focus()
  announce(row.file.name+', страница '+(number+delta)+' из '+rows.length)
 },i+delta<0||i+delta>=rows.length))
 actions.append(action('Удалить',i,()=>{
  resetResult();release(row.source?.canvas);rows.splice(i,1);refresh()
  const next=rows[Math.min(i,rows.length-1)]
  ;(next?.li.querySelector('.actions button:last-child')||$('#choose')).focus()
  announce('Удалена страница '+number+'. Осталось '+rows.length)
 }))
 li.replaceChildren(thumb,name,actions)
}
function refresh(){
 rows.forEach(paint)
 $('#pages').replaceChildren(...rows.map(r=>r.li))
 controls()
}
function announce(message){$('#announce').textContent=message}
$('#options').onchange=()=>{resetResult();refresh()}
$('#accept').onchange=()=>{resetResult();controls()}
$('#jump').onclick=()=>{(output?save:task?$('#cancel'):!$('#matte').hidden&&!$('#accept').checked?$('#accept'):build.disabled||build.hidden?statusBox:build).focus()}
$('#choose').onclick=$('#add').onclick=()=>file.click()
$('#clear').onclick=()=>$('#removeAll').showModal()
$('#confirmClear').onclick=()=>{
 $('#removeAll').close()
 resetResult()
 for(const row of rows)release(row.source?.canvas)
 rows.length=0;$('#accept').checked=false;refresh();$('#choose').focus()
}
for(const button of document.querySelectorAll('dialog > button.soft'))button.onclick=()=>button.parentElement.close()
function receive(files){
 if(task||$('dialog[open]'))return
 const added=Array.from(files,file=>({file,li:document.createElement('li'),turns:0,state:'waiting'}))
 if(!added.length)return
 rows.push(...added)
 prepare(added)
}
file.onchange=()=>{receive(file.files);file.value=''}
document.addEventListener('paste',e=>{if(e.clipboardData?.files.length)receive(e.clipboardData.files)})
document.addEventListener('dragover',e=>{e.preventDefault();$('.stage').classList.add('drag')})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('.stage').classList.remove('drag')})
document.addEventListener('drop',e=>{e.preventDefault();$('.stage').classList.remove('drag');receive(e.dataTransfer.files)})

function start(total){
 resetResult()
 task={cancelled:false}
 $('#progress').max=total;$('#progress').value=0
 refresh()
 return task
}
function finish(job){
 if(job!==task)return
 task=null
 refresh()
 if(job.cancelled)statusBox.textContent='Обработка отменена. Список сохранён.'
}
function failRow(row,error){
 release(row.source?.canvas)
 row.source=null;row.state='error';row.message=error.message||'Не удалось обработать фото.'
}
async function prepare(batch){
 if(task)return
 const job=start(batch.length)
 for(const row of batch){
  if(job.cancelled)break
  const i=rows.indexOf(row)
  statusBox.textContent='Проверяем фото '+($('#progress').value+1)+' из '+batch.length
  row.state='waiting';row.message='Проверяем…';paint(row,i)
  try{
   const source=await photo(row.file,0,true)
   if(job.cancelled){release(source.canvas);break}
   if(source.alpha)$('#accept').checked=false
   row.source=source;row.state='ready'
  }catch(e){if(!job.cancelled)failRow(row,e)}
  paint(row,i);$('#progress').value++
 }
 finish(job)
 if(!job.cancelled)announce('Проверено '+batch.length+' фото. '+statusBox.textContent)
}
$('#cancel').onclick=()=>{
 if(!task)return
 task.cancelled=true
 $('#cancel').disabled=true
 statusBox.textContent='Отменяем…'
}
$('#resume').onclick=()=>prepare(rows.filter(r=>r.state==='waiting'))
build.onclick=()=>{
 const errors=rows.flatMap((r,i)=>r.state==='error'?[(i+1)+'. '+r.file.name]:[])
 if(!errors.length)return assemble()
 $('#excluded').textContent='В PDF не попадут следующие файлы\n'+errors.join('\n')
 $('#omit').showModal()
}
$('#skip').onclick=()=>{$('#omit').close();assemble()}
async function assemble(){
 if(task||build.disabled)return
 const selected=rows.filter(r=>r.state==='ready')
 const job=start(selected.length),pages=[],copies=new Map()
 let bytes=0
 try{
  for(const row of selected){
   const number=rows.indexOf(row)+1
   statusBox.textContent='Собираем PDF · '+(pages.length+1)+' из '+selected.length
   let canvas,blob
   try{
    canvas=(await photo(row.file,row.turns)).canvas
    if(job.cancelled)return
    blob=await encode(canvas)
    if(job.cancelled)return
    pages.push({blob,w:canvas.width,h:canvas.height,box:box(row)})
   }catch(e){
    if(!job.cancelled)failRow(row,e)
    return
   }finally{release(canvas)}
   try{bytes=Pdf.addSize(bytes,blob.size)}
   catch(e){throw Error('Страница '+number+'. '+e.message)}
   copies.set(row,blob)
   $('#progress').value=pages.length
  }
  const pdf=Pdf.write(pages)
  output={url:URL.createObjectURL(pdf),copies}
  save.href=output.url
  const summary=label(pages.length)+(pages.length<rows.length?' из '+rows.length+' фото':'')+' · '+pdf.size.toLocaleString('ru-RU')+' байт'
  $('#size').textContent=summary;$('#size').dataset.bytes=pdf.size
  $('#result').hidden=false
  announce('Документ готов. '+summary)
 }catch(e){problem(e.message||'Не удалось собрать PDF. Выберите меньше фото.')}
 finally{finish(job);if(output)save.focus({preventScroll:true})}
}
refresh()
