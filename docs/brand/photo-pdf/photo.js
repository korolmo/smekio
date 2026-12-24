// Inspect containers before asking the browser to allocate decoded pixels.
function inspect(buffer){
 const view=new DataView(buffer),n=buffer.byteLength
 const u8=i=>view.getUint8(i),u16=i=>view.getUint16(i),u32=i=>view.getUint32(i)
 const tag=i=>String.fromCharCode(u8(i),u8(i+1),u8(i+2),u8(i+3))
 const bad=()=>{throw Error('Файл не открылся. Выберите статичный JPG, PNG или WebP.')}
 const animated=()=>{throw Error('Анимация не поддерживается. Выберите один кадр.')}
 let orientation=1
 function exif(start,end){
  if(start+6<=end&&tag(start)==='Exif')start+=6
  if(start+8>end)bad()
  const le=u16(start)===0x4949
  if((!le&&u16(start)!==0x4d4d)||view.getUint16(start+2,le)!==42)bad()
  const base=start+view.getUint32(start+4,le)
  if(base+2>end)bad()
  const count=view.getUint16(base,le)
  for(let i=0;i<count;i++){
   const p=base+2+i*12
   if(p+12>end)bad()
   if(view.getUint16(p,le)===274){
    orientation=view.getUint16(p+8,le)
    if(orientation<1||orientation>8)bad()
    return
   }
  }
 }
 function size(w,h,kind){
  if(!w||!h||w*h>16000000||Math.max(w,h)>8192)throw Error('Выберите фото до 16 Мп и 8192 px по стороне.')
  return orientation>=5?{w:h,h:w,kind}:{w,h,kind}
 }
 if(n<12)bad()
 if(u16(0)===0xffd8){
  let w,h
  for(let i=2;i+4<=n;){
   if(u8(i++)!==255)bad()
   while(i<n&&u8(i)===255)i++
   if(i+3>n)bad()
   const marker=u8(i++),len=u16(i)
   if(len<2||i+len>n)bad()
   if(marker===0xda&&w&&h)return size(w,h,'jpeg')
   if(marker===0xe1&&len>=8&&tag(i+2)==='Exif')exif(i+2,i+len)
   if([192,193,194].includes(marker)){
    if(len<8||w)bad()
    h=u16(i+3);w=u16(i+5)
   }
   i+=len
  }
 }else if(n>=33&&u32(0)===0x89504e47&&u32(4)===0x0d0a1a0a&&u32(8)===13&&tag(12)==='IHDR'){
  for(let i=33;i+12<=n;){
   const key=tag(i+4),end=i+8+u32(i)
   if(end+4>n)bad()
   if(key==='acTL')animated()
   if(key==='eXIf')exif(i+8,end)
   if(key==='IDAT')return size(u32(16),u32(20),'png')
   i=end+4
  }
 }else if(tag(0)==='RIFF'&&tag(8)==='WEBP'){
  const limit=view.getUint32(4,true)+8
  if(limit>n)bad()
  let w,h,frame=false
  for(let i=12;i+8<=limit;){
   const key=tag(i),len=view.getUint32(i+4,true),p=i+8
   if(p+len>limit)bad()
   if(key==='ANIM'||key==='ANMF')animated()
   if(key==='EXIF')exif(p,p+len)
   if(key==='VP8X'){
    if(len!==10||w)bad()
    if(u8(p)&2)animated()
    w=1+(view.getUint32(p+4,true)&0xffffff)
    h=1+(view.getUint32(p+6,true)>>>8)
    size(w,h,'webp')
   }
   if(key==='VP8 '||key==='VP8L'){
    const lossless=key==='VP8L'
    if(frame||len<(lossless?5:10))bad()
    const bits=view.getUint32(p+1,true)
    const a=lossless?1+(bits&16383):view.getUint16(p+6,true)&16383
    const b=lossless?1+((bits>>>14)&16383):view.getUint16(p+8,true)&16383
    if(w&&(a!==w||b!==h))bad()
    w=a;h=b;frame=true
   }
   i=p+len+(len%2)
  }
  if(frame)return size(w,h,'webp')
 }
 bad()
}

function hasTransparency(image){
 const strip=document.createElement('canvas')
 strip.width=image.width;strip.height=64
 try{
  const ctx=strip.getContext('2d',{willReadFrequently:true})
  for(let y=0;y<image.height;y+=64){
   const h=Math.min(64,image.height-y)
   ctx.clearRect(0,0,image.width,h)
   ctx.drawImage(image,0,y,image.width,h,0,0,image.width,h)
   const pixels=ctx.getImageData(0,0,image.width,h).data
   for(let i=3;i<pixels.length;i+=4)if(pixels[i]!==255)return true
  }
  return false
 }finally{strip.width=strip.height=0}
}

async function photo(file,turns=0,thumbnail=false){
 if(file.size>20*1024*1024)throw Error('Файл больше 20 МиБ. Выберите уменьшенную копию.')
 const {w,h,kind}=inspect(await file.arrayBuffer())
 const scale=Math.min(1,2560/Math.max(w,h),Math.sqrt(4e6/(w*h)))
 const width=Math.max(1,Math.floor(w*scale)),height=Math.max(1,Math.floor(h*scale))
 const image=await createImageBitmap(file,{imageOrientation:'from-image'}).catch(()=>{throw Error('Не удалось открыть фото. Проверьте файл.')})
 try{
  if(image.width!==w||image.height!==h)throw Error('Не удалось проверить ориентацию снимка.')
  const alpha=thumbnail&&kind!=='jpeg'&&hasTransparency(image)
  const factor=thumbnail?Math.min(1,180/Math.max(width,height)):1
  const a=Math.max(1,Math.round(width*factor)),b=Math.max(1,Math.round(height*factor))
  const canvas=document.createElement('canvas')
  canvas.width=turns%2?b:a;canvas.height=turns%2?a:b
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('Недостаточно памяти. Выберите фото меньшего размера.')
  ctx.fillStyle='white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.translate(canvas.width/2,canvas.height/2)
  ctx.rotate(turns*Math.PI/2)
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(image,-a/2,-b/2,a,b)
  return {canvas,alpha,width,height}
 }finally{image.close()}
}

async function encode(canvas){
 const blob=await new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('Сохранение заняло слишком много времени. Повторите попытку.')),30000)
  canvas.toBlob(value=>{clearTimeout(timeout);resolve(value)},'image/jpeg',.92)
 })
 if(!blob||blob.type!=='image/jpeg'||blob.size<4||
   new DataView(await blob.slice(0,2).arrayBuffer()).getUint16(0)!==0xffd8)
  throw Error('Браузер не смог сохранить страницу. Повторите попытку.')
 return blob
}
