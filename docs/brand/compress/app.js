const $=s=>document.querySelector(s)
const show=(s,on)=>$(s).hidden=!on
const text=(s,value)=>$(s).textContent=value
const buttons=(s,key,val)=>document.querySelectorAll(s).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[key]===val)))
const unit=n=>n.toLocaleString('ru-RU')
const size=n=>n<1000?unit(n)+' Б':n<1000000?unit(n/1000)+' КБ':unit(Math.ceil(n/1000)/1000)+' МБ'
const kindName=k=>k==='jpeg'?'JPG':k.toUpperCase()
const remember=(k,value)=>{try{localStorage.setItem('smekio-demo-'+k,JSON.stringify(value))}catch{}}
let fox=true
try{fox=localStorage.getItem('smekio-demo-fox')!=='false';$('#theme').value=JSON.parse(localStorage.getItem('smekio-demo-theme'))||'light dark'}catch{}
function theme(){document.documentElement.style.colorScheme=$('#theme').value}
theme()
$('#theme').onchange=()=>{theme();remember('theme',$('#theme').value)}
show('.fox',fox)
const script=document.createElement('script')
script.src='sample.js'
$('#demo').disabled=true
script.onload=()=>{$('#demo img').src=window.sampleImage;$('#demo').disabled=false}
script.onerror=()=>show('#demo',false)
document.head.append(script)
let src=null,result=null,mode='limit',preset='500',generation=0,busy=false
let target=0,zoom=false,transferURL
function opts(){
 const limit=Number(preset==='custom'?$('#custom').value:preset)*1000
 const kind=$('#format').value||src?.kind||'jpeg'
 return {kind,limit,mode,quality:$('#quality').value/100,color:$('#color').value,scale:1,low:false,
   lossy:kind==='png'&&$('#pngMode').value==='max'}
}
function notice(title,msg,success=false){
 text('#status',title);text('#hint',msg)
 show('.portrait',success&&fox)
}
function fail(msg){show('#error',true);text('#error',msg)}
function revoke(){
 if(result?.url)URL.revokeObjectURL(result.url)
 result=null
 $('#copy').removeAttribute('src');$('#save').removeAttribute('href')
 ;['#result','#metrics','#copy','#slider','#comparison','#alternatives'].forEach(s=>show(s,false))
 show('#apply',true)
 if(src)text('#sourceNote',src.alpha?'Проверьте прозрачные участки на снимке.':'Оригинал остаётся в памяти вкладки.')
}
function active(value){
 busy=value;$('#options').disabled=value
 show('#cancel',value);show('#apply',!value&&!result)
 $('#choose').disabled=value
 $('#demo').disabled=value||!window.sampleImage
}
function refresh(){
 if(window.batchActive?.()){window.batchRefresh();return}
 revoke();show('#error',false)
 const {kind,limit,lossy}=opts(),png=kind==='png'
 const matte=!!src?.alpha&&kind==='jpeg'
 const invalid=mode==='limit'&&(!Number.isInteger(limit/1000)||limit<1000||limit>1e9)
 show('#limits',mode==='limit');show('#auto',mode==='auto')
 show('#qualityBox',mode==='manual'&&!png);show('#png',png)
 const converting=png&&$('#pngMode').value==='convert'
 show('#convertFormat',converting);show('#matte',matte)
 $('#frame').style.backgroundColor=matte?$('#color').value:'transparent'
 $('#frame').classList.toggle('checker',!matte)
 text('#pngNote',converting?'WebP поддерживает прозрачность. Для JPG выберите фон.':lossy?'Сократим число оттенков. Проверьте цвета на копии. Прозрачность останется.':'Сохраним цвета и прозрачность. Вес может остаться прежним.')
 text('#q',$('#quality').value+'%')
 $('#apply').disabled=busy||!src||invalid||converting||(matte&&!$('#accept').checked)
 if(converting)notice('Выберите формат копии','Для возврата выберите «Без потерь».')
 else if(invalid)notice('Проверьте лимит','Введите целое число от 1 до 1 000 000 КБ.')
 else if(!src)notice('Выберите фотографию','Лимит можно задать до выбора файла.')
 else if(matte&&!$('#accept').checked)notice('Подтвердите замену фона','У JPG нет прозрачности.')
 else notice(mode==='limit'?'Цель — до '+size(limit):mode==='auto'?'Автоматическое сжатие':'Ваши настройки',
  'Формат копии — '+kindName(kind)+'. Оригинал останется на устройстве.')
}
function clear(){
 generation++;active(false);revoke()
 if(src)URL.revokeObjectURL(src.url)
 src=null;$('#original').removeAttribute('src')
 $('#file').value='';$('#accept').checked=false
 show('#start',true);show('#loaded',false);zoom=false;fit();refresh()
}
function fit(){
 $('#view').classList.toggle('zoom',zoom)
 text('#zoom',zoom?'Вписать':'100%')
 if(!src)return
 const w=src.w,h=src.h
 const box=$('#view')
 const scale=zoom?1:Math.min(box.clientWidth/w,box.clientHeight/h)
 $('#frame').style.width=Math.max(1,w*scale)+'px'
 $('#frame').style.height=Math.max(1,h*scale)+'px'
}
// Updating the frame can change the view's scrollbars. Do it outside the observer cycle.
new ResizeObserver(()=>requestAnimationFrame(fit)).observe($('#view'))
$('#zoom').onclick=()=>{zoom=!zoom;fit()}
function split(value){
 $('#split').value=value;$('#frame').style.setProperty('--pos',value+'%')
 buttons('[data-pos]','pos',String(value))
}
$('#split').oninput=e=>split(e.target.value)
document.querySelectorAll('[data-pos]').forEach(b=>b.onclick=()=>split(b.dataset.pos))
async function load(file){
 if(!file||busy)return
 const ticket=++generation
 active(true);show('#error',false);notice('Открываем фото…','Проверяем формат и размеры.')
 try{
   const next=await Codec.read(file)
   if(ticket!==generation){URL.revokeObjectURL(next.url);return}
   if(src)URL.revokeObjectURL(src.url)
   src=next;zoom=false;$('#accept').checked=false
   text('#name',file.name)
   text('#meta',kindName(src.kind)+' · '+src.w+' × '+src.h+' px · '+size(file.size))
   text('#sourceNote',src.alpha?'Фон в клетку обозначает прозрачность.':'Оригинал доступен до закрытия страницы или удаления снимка.')
   $('#original').src=src.url
   show('#start',false);show('#loaded',true);active(false);refresh();fit()
 }catch(e){if(ticket===generation){active(false);refresh();fail(e.message)}}
}
function receive(files){
  if(!files?.length)return
 if(window.batchReceive&&(files.length>1||window.batchActive())){
   if(src||busy){fail('Сначала сохраните нужную копию и уберите открытое фото.');return}
   window.batchReceive(Array.from(files));return
 }
 if(src){fail('Сначала сохраните нужную копию и уберите открытое фото.');return}
 load(files[0])
}
$('#choose').onclick=()=>$('#file').click()
$('#file').onchange=e=>{receive(e.target.files);e.target.value=''}
$('#demo').onclick=async()=>{
 const img=$('#demo img')
 try{
   await img.decode()
   const c=document.createElement('canvas')
   c.width=img.naturalWidth;c.height=img.naturalHeight
   c.getContext('2d').drawImage(img,0,0)
   const jpeg=await Codec.encode(c,'image/jpeg',1)
   if(!src)load(new File([jpeg],'Маяк.jpg',{type:jpeg.type}))
 }catch{fail('Не удалось открыть пример. Попробуйте своё фото.')}
}
document.addEventListener('paste',e=>{
 if(e.clipboardData.files.length){e.preventDefault();receive(e.clipboardData.files)}
})
document.addEventListener('dragover',e=>{e.preventDefault();$('#drop').classList.add('over')})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('#drop').classList.remove('over')})
document.addEventListener('drop',e=>{
 e.preventDefault();$('#drop').classList.remove('over');receive(e.dataTransfer.files)
})
$('#clear').onclick=()=>{clear();$('#choose').focus()}
$('#cancel').onclick=()=>{generation++;active(false);refresh();notice('Обработка отменена','Параметры сохранены.')}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
 mode=b.dataset.mode;buttons('[data-mode]','mode',mode);refresh()
})
function setLimit(value){
 preset=value;buttons('[data-limit]','limit',value)
 show('#customBox',preset==='custom');refresh()
}
document.querySelectorAll('[data-limit]').forEach(b=>b.onclick=()=>{setLimit(b.dataset.limit);if(preset==='custom')$('#custom').focus()})
$('#options').oninput=e=>{
 if(e.target.id==='format'||e.target.id==='color')$('#accept').checked=false
 if(e.target.id==='format')$('#pngMode').value='lossless'
 refresh()
}
for(const [id,kind] of [['#toJpeg','jpeg'],['#toWebp','webp']]){
 $(id).onclick=()=>{$('#format').value=kind;$('#pngMode').value='lossless';$('#accept').checked=false;refresh();$('#format').focus()}
}
$('#undo').onclick=()=>{$('#format').value='';$('#pngMode').value='lossless';$('#accept').checked=false;refresh();$('#format').focus()}
function render(r,opt,met){
 result={...r,kind:opt.kind,url:URL.createObjectURL(r.blob)}
 const n=r.blob.size,orig=src.file.size
 $('#copy').src=result.url
 $('#save').href=result.url
 $('#save').download=src.file.name.replace(/\.[^.]*$/,'')+'-копия.'+(opt.kind==='jpeg'?'jpg':opt.kind)
 text('#before',size(orig));text('#after',size(n))
 $('#after').dataset.bytes=n;$('#after').title=unit(n)+' байт'
 text('#savings',n===orig?'Без изменений':(n<orig?'−':'+')+unit(Math.round(Math.abs(n-orig)*1000/orig)/10)+'%')
 ;['#metrics','#copy','#slider','#comparison'].forEach(s=>show(s,true))
 split(50)
 show('#apply',false);show('#alternatives',!met);show('#result',met)
 const dimensions=r.w+' × '+r.h+' px'
 const formatted=kindName(opt.kind)+' · '+dimensions+' · '+unit(n)+' байт'
 if(met){
   notice(r.original?(opt.mode==='limit'?'Уже подходит':'Оригинал компактнее'):n>orig?'Копия стала больше':'Копия готова',formatted,true)
   show('#share',!!navigator.share&&!!navigator.canShare?.({files:[shareFile()]}))
 }else{
   target=Math.ceil(n/1000)
   notice('Лимит превышен',formatted+'. Превышение на '+unit(n-opt.limit)+' байт. Выберите, что изменить.')
   show('#lower',opt.kind==='png'?!opt.lossy:!opt.low)
   text('#lower',opt.kind==='png'?'Сократить число оттенков':'Снизить качество')
   show('#smaller',r.w>1||r.h>1)
   text('#smaller','Уменьшить до '+Math.max(1,Math.round(r.w/2))+' × '+Math.max(1,Math.round(r.h/2))+' px')
   text('#higher','Повысить лимит до '+unit(target)+' КБ')
 }
 text('#sourceNote',r.original?'Вы получите точную копию исходного файла.':r.w!==src.w?'Размер изменён. Копия показана в границах исходного кадра.':'Сравните детали до сохранения. Оригинал не изменён.')
}
function shareFile(){return new File([result.blob],$('#save').download,{type:result.blob.type})}
let attempt
async function run(opt){
 if(!src||busy||$('#apply').disabled)return
 const ticket=++generation
 attempt=opt;revoke();active(true);show('#error',false)
 notice('Проверяем вес копии…','Обработка на этом устройстве.')
 try{
   const r=await Codec.compress(src,opt,()=>ticket===generation)
   if(ticket!==generation)return
   active(false);render(r,opt,opt.mode!=='limit'||Codec.fits(r.blob,opt.limit))
 }catch(e){if(ticket===generation){active(false);refresh();fail(e.message)}}
}
$('#apply').onclick=()=>run(opts())
$('#smaller').onclick=()=>run({...attempt,scale:attempt.scale/2})
$('#lower').onclick=()=>{
 if(attempt.kind==='png'){$('#pngMode').value='max';refresh()}
 run({...attempt,low:true,lossy:attempt.kind==='png'})
}
$('#higher').onclick=()=>{$('#custom').value=target;setLimit('custom');run({...attempt,limit:target*1000})}
$('#share').onclick=async()=>{try{await navigator.share({files:[shareFile()]})}catch(e){if(e.name!=='AbortError')fail('Сохраните копию и отправьте её из галереи.')}}
const integrated=location.protocol==='http:'&&location.hostname==='127.0.0.1'
let editorReady,transferRequest,editorTransfer
const convertedCopies=new WeakMap()
if(integrated)text('#continue','Нанести размеры →')
async function openEditor(blob,name){
 const dialog=$('#editorDialog'),frame=$('#editorFrame')
 const controller=new AbortController()
 editorTransfer=controller
 dialog.showModal()
 try{
   if(!editorReady){
     editorReady=new Promise((resolve,reject)=>{
       frame.addEventListener('load',()=>{
         if(typeof frame.contentWindow.openCompressedPhoto==='function')resolve()
         else reject(Error('Редактор недоступен. Запустите локальный Vite.'))
       },{once:true})
       frame.src='/'
     })
   }
   await editorReady
   if(dialog.open&&!controller.signal.aborted)await frame.contentWindow.openCompressedPhoto(blob,name,controller.signal)
 }catch(e){
   if(!controller.signal.aborted){dialog.close();fail(e.message)}
 }
}
function returnToCompression(){
 editorTransfer?.abort()
 $('#editorDialog').close()
}
$('#editorReturn').onclick=returnToCompression
$('#editorDialog').oncancel=e=>{e.preventDefault();returnToCompression()}
function continuePhoto(copy,name){
 if(integrated){
   if(copy.kind!=='webp'){openEditor(copy.blob,name);return}
   transferRequest={copy,name}
   text('#transfer','Редактор принимает JPG и PNG. Подготовить PNG из копии WebP? Размер файла может вырасти.')
   $('#nextPhoto').src=copy.url;show('#convert',true);$('#handoff').showModal();return
 }
 const webp=result.kind==='webp'
 text('#transfer',webp?'Редактор принимает JPG и PNG. Подготовить PNG из копии WebP? Размер файла может вырасти.':'Предпросмотр передачи копии в редактор. Нанесение размеров в этом макете недоступно.')
 $('#nextPhoto').src=result.url
 show('#convert',webp);$('#handoff').showModal()
}
$('#continue').onclick=()=>continuePhoto(result,$('#save').download)
$('#convert').onclick=async()=>{
 const dialog=$('#handoff'),pending=transferRequest,request=pending?.copy||result
 try{
   await $('#nextPhoto').decode()
   const c=document.createElement('canvas');c.width=request.w;c.height=request.h
   c.getContext('2d').drawImage($('#nextPhoto'),0,0)
   const png=convertedCopies.get(request.blob)||await Codec.encode(c,'image/png')
   if(!dialog.open||(pending?pending!==transferRequest:request!==result))return
   if(pending){
     convertedCopies.set(request.blob,png)
     dialog.close();openEditor(png,pending.name.replace(/\.webp$/i,'.png'));return
   }
   transferURL=URL.createObjectURL(png);$('#nextPhoto').src=transferURL
   text('#transfer','Подготовлена копия PNG · '+size(png.size)+'. Это предпросмотр передачи. Сам редактор ещё не подключён.')
   show('#convert',false)
 }catch{text('#transfer','Не удалось подготовить копию PNG. Вернитесь к сжатию.')}
}
$('#return').onclick=()=>$('#handoff').close()
$('#handoff').onclose=()=>{if(transferURL)URL.revokeObjectURL(transferURL);transferURL=null;transferRequest=null;$('#nextPhoto').removeAttribute('src')}
refresh()

