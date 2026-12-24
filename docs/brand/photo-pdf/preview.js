const preview=$('#preview'),view=$('#view')
let displayed=null,zoomed=false,request=0,previewQueue=Promise.resolve()
function clearPreview(){
 request++
 if(displayed?.url)URL.revokeObjectURL(displayed.url)
 release(displayed?.canvas)
 displayed=null
 view.replaceChildren()
}
function drawPreview(){
 if(!displayed)return
 const {row,canvas,img}=displayed,b=box(row)
 const scale=zoomed?(canvas?.width||img.naturalWidth)/b.w:
  Math.min((view.clientWidth-12)/b.width,(view.clientHeight-12)/b.height)
 view.replaceChildren(sheet(b,canvas||img,scale))
 view.scrollLeft=view.scrollTop=0
 $('#zoom').textContent=zoomed?'Вписать':'100%'
}
function openPreview(row){
 if(!preview.open)preview.showModal()
 clearPreview()
 const id=request
 const available=rows.filter(r=>r.state==='ready'&&!r.layoutError)
 const index=available.indexOf(row)
 const position=output?index+1:rows.indexOf(row)+1
 $('#current').textContent='Страница '+position+' из '+(output?available.length:rows.length)
 $('#prev').disabled=index===0;$('#next').disabled=index===available.length-1
 $('#prev').onclick=()=>openPreview(available[index-1])
 $('#next').onclick=()=>openPreview(available[index+1])
 $('#zoom').disabled=true;zoomed=false
 $('#caption').textContent='Открываем страницу…'
 previewQueue=previewQueue.then(async()=>{
  if(id!==request)return
  let url,canvas
  try{
   const blob=output?.copies.get(row)
   let img
   if(blob){
    img=new Image()
    url=URL.createObjectURL(blob)
    img.alt='Страница PDF';img.src=url
    await img.decode()
   }else{
    canvas=(await photo(row.file,row.turns)).canvas
   }
   if(id!==request)return
   displayed={row,canvas,img,url}
   $('#caption').textContent=(blob?'Копия в PDF · ':'Предпросмотр · ')+row.file.name
   $('#zoom').disabled=false
   drawPreview()
  }catch{
   if(id===request)$('#caption').textContent='Не удалось показать страницу. Откройте её ещё раз.'
  }finally{
   if(id!==request||!displayed){release(canvas);if(url)URL.revokeObjectURL(url)}
  }
 })
}
$('#zoom').onclick=()=>{zoomed=!zoomed;drawPreview()}
$('#close').onclick=()=>preview.close()
preview.onclose=clearPreview
window.addEventListener('resize',drawPreview)
