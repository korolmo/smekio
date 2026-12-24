// A series owns Files and completed Blobs; only the current photo is decoded.
let batchRows=[],batchRunning=false,batchCancelled=false,batchArchiveURL=null,batchArchiveRevision=0
window.batchActive=()=>batchRows.length>0
const batchList=$('#batchList')
function batchButton(label,action){
 const button=document.createElement('button');button.className='soft';button.textContent=label;button.onclick=action;return button
}
function batchItem(file){
 const row={file,state:'waiting',detail:'Ожидает обработки',output:null,url:null,preview:null}
 const li=document.createElement('li'),heading=document.createElement('b'),status=document.createElement('p'),details=document.createElement('details'),summary=document.createElement('summary'),info=document.createElement('p'),actions=document.createElement('div')
 heading.textContent=file.name;summary.textContent='Подробнее';details.append(summary,info)
 const preview=document.createElement('img');preview.alt='Предпросмотр копии или выбранного фона';preview.hidden=true;details.append(preview)
 const save=document.createElement('a');save.className='soft';save.textContent='Скачать';save.hidden=true
 const retry=batchButton('Повторить',()=>batchRun([row])),remove=batchButton('Удалить',()=>batchRemove(row))
 retry.setAttribute('aria-label','Повторить '+file.name);remove.setAttribute('aria-label','Удалить '+file.name);save.setAttribute('aria-label','Скачать '+file.name)
 const measure=batchButton('Нанести размеры →',()=>continuePhoto({...row.output,url:row.url},row.output.name))
 measure.hidden=true;measure.setAttribute('aria-label','Нанести размеры '+file.name)
 actions.className='batchRowActions';actions.append(save,measure,retry,remove);li.append(heading,status,details,actions);batchList.append(li)
 Object.assign(row,{li,status,info,details,previewImg:preview,save,measure,retry,remove})
 details.ontoggle=()=>batchPreview(row);return row
}
function batchRelease(row){
 if(row.url)URL.revokeObjectURL(row.url)
 if(row.preview)URL.revokeObjectURL(row.preview)
 row.url=row.preview=null;row.output=null
 row.previewImg.removeAttribute('src');row.previewImg.hidden=true
 row.save.removeAttribute('href')
}
function batchPreview(row){
 const url=row.url||row.preview
 row.previewImg.hidden=!url||!row.details.open
 if(url&&row.details.open)row.previewImg.src=url
 else row.previewImg.removeAttribute('src')
}
function batchRender(row){
 row.li.dataset.state=row.state;row.status.textContent=row.detail
 row.info.textContent='Исходник · '+unit(row.file.size)+' байт'+(row.output?' → '+unit(row.output.blob.size)+' байт · '+row.output.w+' × '+row.output.h+' px':'')
 row.retry.hidden=!['error','cancelled'].includes(row.state);row.retry.disabled=batchRunning||!batchSettingsValid()
 row.remove.disabled=batchRunning&&row.state==='working'
 row.save.hidden=row.state!=='ready'
 row.measure.hidden=!integrated||row.state!=='ready';row.measure.disabled=batchRunning
 if(row.output){row.save.href=row.url;row.save.download=row.output.name;row.previewImg.style.backgroundColor='transparent'}
 batchPreview(row)
}
function batchInvalidate(){
 batchArchiveRevision++
 if(batchArchiveURL)URL.revokeObjectURL(batchArchiveURL)
 batchArchiveURL=null;$('#batchZip').removeAttribute('href');show('#batchZip',false);text('#batchArchiveSize','')
}
function batchCounts(){
 const ready=batchRows.filter(r=>r.state==='ready'),errors=batchRows.filter(r=>r.state==='error'||r.state==='cancelled')
 const finished=batchRows.filter(r=>!['waiting','working'].includes(r.state)).length
 text('#batchSummary',`${ready.length} из ${batchRows.length} готовы · ${finished} обработано${errors.length?' · Проблемы: '+errors.length:''}`)
 $('#batchProgress').max=Math.max(1,batchRows.length);$('#batchProgress').value=finished
 $('#batchRetry').hidden=!errors.length||batchRunning;$('#batchRetry').textContent='Повторить '+errors.length
 $('#batchApply').disabled=batchRunning||!batchSettingsValid();$('#batchAdd').disabled=batchRunning;$('#batchClear').disabled=batchRunning
 show('#batchCancel',batchRunning&&!batchCancelled)
 return ready
}
function batchSettingsValid(){
 const opt=opts();return !(mode==='limit'&&(!Number.isInteger(opt.limit/1000)||opt.limit<1000||opt.limit>1e9))&&$('#pngMode').value!=='convert'
}
window.batchRefresh=()=>{
 const kind=$('#format').value
 show('#apply',false);show('#result',false);show('#alternatives',false);show('#batchActions',true);show('#error',false)
 show('#limits',mode==='limit');show('#auto',mode==='auto');show('#qualityBox',mode==='manual'&&kind!=='png');show('#png',!kind||kind==='png');show('#matte',kind==='jpeg')
 show('#convertFormat',$('#pngMode').value==='convert');text('#q',$('#quality').value+'%')
 text('#pngNote',$('#pngMode').value==='max'?'Цвета PNG могут измениться. Проверьте копии в подробностях. Прозрачность сохранится.':'Для PNG выбирайте сохранение цветов или максимальное сжатие.')
 notice(batchRunning?'Обрабатываем серию…':'Настройки серии','Лимит проверяется отдельно для каждого фото.')
 batchRows.forEach(row=>{row.retry.disabled=batchRunning||!batchSettingsValid()});batchCounts()
}
async function batchArchive(){
 const ready=batchCounts();batchInvalidate();if(!ready.length)return
 const revision=batchArchiveRevision
 text('#batchArchiveSize','Готовим ZIP…')
 try{
   const zip=await BatchZip.create(ready.map(r=>r.output),()=>revision===batchArchiveRevision)
   if(revision!==batchArchiveRevision)return
   batchArchiveURL=URL.createObjectURL(zip);$('#batchZip').href=batchArchiveURL
   text('#batchArchiveSize','Размер ZIP: '+unit(zip.size)+' байт');$('#batchArchiveSize').dataset.bytes=zip.size
   text('#batchZip',`Скачать ${ready.length} фото одним архивом ↓`);show('#batchZip',true)
 }catch(e){if(revision===batchArchiveRevision)text('#batchArchiveSize',e.message)}
}
window.batchReceive=files=>{
 if(batchRunning)return
 batchRows.push(...files.map(batchItem));batchRows.forEach(batchRender)
 show('#batch',true);show('#start',false);show('#loaded',false);window.batchRefresh();batchArchive()
 $('#batchApply').focus()
}
function batchRemove(row){
 const index=batchRows.indexOf(row);if(index<0||row.state==='working')return
 batchRelease(row);row.li.remove();batchRows.splice(index,1)
 if(!batchRows.length){batchReset();return}
 batchCounts();if(!batchRunning)batchArchive()
 ;(batchRows[Math.min(index,batchRows.length-1)]?.remove||$('#batchApply')).focus()
}
function batchReset(){
 batchInvalidate();batchRows.forEach(batchRelease);batchRows=[];batchList.replaceChildren()
 show('#batch',false);show('#batchActions',false);clear();$('#choose').focus()
}
async function batchRun(selected){
 if(batchRunning||!batchSettingsValid()||!selected.length)return
 const settings=opts(),format=$('#format').value,accepted=$('#accept').checked,lossy=$('#pngMode').value==='max'
 batchRunning=true;batchCancelled=false;$('#options').disabled=true;batchInvalidate()
 selected.forEach(row=>{batchRelease(row);row.state='waiting';row.detail='Ожидает обработки';batchRender(row)})
 window.batchRefresh();batchRows.forEach(batchRender)
 for(const row of selected){
   if(batchCancelled)break
   if(!batchRows.includes(row))continue
   row.state='working';row.detail='Обрабатываем…';batchRender(row);batchCounts()
   let source
   try{
     source=await Codec.read(row.file)
     if(batchCancelled)break
     const kind=format||source.kind,opt={...settings,kind,lossy:kind==='png'&&lossy}
     if(kind==='jpeg'&&source.alpha&&!accepted){
       row.preview=URL.createObjectURL(row.file);row.previewImg.style.backgroundColor=settings.color
       throw Error('Для JPG подтвердите замену прозрачности выбранным фоном. Предпросмотр — в подробностях.')
     }
     const result=await Codec.compress(source,opt,()=>!batchCancelled)
     if(batchCancelled)break
     if(opt.mode==='limit'&&!Codec.fits(result.blob,opt.limit))throw Error('Лимит превышен: '+unit(result.blob.size)+' байт. Измените лимит, формат или режим и повторите.')
     const name=row.file.name.replace(/\.[^.]*$/,'')+'-копия.'+(kind==='jpeg'?'jpg':kind)
     row.output={...result,name,kind};row.url=URL.createObjectURL(result.blob)
     row.state='ready';row.detail=result.original?'Уже подходит · '+unit(result.blob.size)+' байт':'Готово · '+unit(result.blob.size)+' байт'+(result.blob.size>row.file.size?' · Копия стала больше':'')
   }catch(e){if(!batchCancelled){row.state='error';row.detail=e.message}}
   finally{if(source){URL.revokeObjectURL(source.url);source.canvas.width=source.canvas.height=0}batchRender(row);batchCounts()}
 }
 for(const row of selected)if(batchRows.includes(row)&&['waiting','working'].includes(row.state)){row.state='cancelled';row.detail='Обработка отменена';batchRender(row)}
 batchRunning=false;$('#options').disabled=false;window.batchRefresh();batchRows.forEach(batchRender)
 notice(batchCancelled?'Обработка отменена':'Обработка завершена','Готовые копии доступны для скачивания.',batchRows.every(r=>r.state==='ready')&&!batchCancelled)
 await batchArchive()
}
$('#batchApply').onclick=()=>batchRun(batchRows.slice())
$('#batchRetry').onclick=()=>batchRun(batchRows.filter(r=>['error','cancelled'].includes(r.state)))
$('#batchCancel').onclick=()=>{batchCancelled=true;show('#batchCancel',false);notice('Отменяем обработку…','Готовые копии сохранятся.')}
$('#batchAdd').onclick=()=>$('#file').click()
$('#batchClear').onclick=batchReset

