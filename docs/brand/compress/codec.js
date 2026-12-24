// The preview always compares the exact downloadable Blob with the requested byte limit.
const Codec=(()=>{
 const fits=(blob,limit)=>blob.size<=limit
 const encode=(canvas,type,quality)=>new Promise((resolve,reject)=>{
   canvas.toBlob(blob=>blob && blob.type===type?resolve(blob):reject(Error('Браузер не смог сохранить этот формат. Попробуйте другой.')),type,quality)
 })
 async function read(file){
   const header=new Uint8Array(await file.slice(0,32).arrayBuffer())
   const tag=(i,n)=>String.fromCharCode(...header.slice(i,i+n))
   let kind=''
   if(header[0]===255&&header[1]===216&&header[2]===255)kind='jpeg'
   if(header[0]===137&&tag(1,3)==='PNG')kind='png'
   if(tag(0,4)==='RIFF'&&tag(8,4)==='WEBP')kind='webp'
   if(!kind)throw Error('Выберите статичный JPG, PNG или WebP.')
   if(kind==='webp'&&tag(12,4)==='VP8X'&&(header[20]&2))throw Error('Анимация WebP не поддерживается. Выберите один кадр.')
   if(kind==='png'){
     // APNG has an acTL chunk before the first IDAT.
     const data=new DataView(await file.arrayBuffer())
     for(let i=8;i+12<=data.byteLength;i+=12+data.getUint32(i)){
       if(data.getUint32(i+4)===0x6163544c)throw Error('Анимированный PNG не поддерживается.')
       if(data.getUint32(i+4)===0x49444154)break
     }
   }
   const img=new Image()
   const url=URL.createObjectURL(file)
   img.src=url
   try{
     await img.decode()
     const w=img.naturalWidth,h=img.naturalHeight
     if(w*h>16000000||Math.max(w,h)>8192)throw new RangeError('Для макета выберите фото до 16 Мп и 8192 пикселей по стороне.')
     const canvas=draw(img,w,h)
     let alpha=false
     if(kind!=='jpeg'){
       const ctx=canvas.getContext('2d')
       for(let y=0;y<h&&!alpha;y+=128){
         const pixels=ctx.getImageData(0,y,w,Math.min(128,h-y)).data
         for(let j=3;j<pixels.length;j+=4)if(pixels[j]!==255){alpha=true;break}
       }
     }
     return {canvas,kind,w,h,file,url,alpha}
   }catch(e){URL.revokeObjectURL(url);throw e instanceof RangeError?e:Error('Фото не открылось. Проверьте файл или выберите другое.')}
 }
 function draw(img,w,h,color){
   const c=document.createElement('canvas')
   c.width=w;c.height=h
   const ctx=c.getContext('2d')
   if(color){ctx.fillStyle=color;ctx.fillRect(0,0,w,h)}
   ctx.imageSmoothingQuality='high'
   ctx.drawImage(img,0,0,w,h)
   return c
 }
 function reduceColors(c){
   const ctx=c.getContext('2d'),im=ctx.getImageData(0,0,c.width,c.height)
   for(let i=0;i<im.data.length;i+=4){
     for(let k=i;k<i+3;k++)im.data[k]=Math.round(im.data[k]/17)*17
   }
   ctx.putImageData(im,0,0)
 }
 async function compress(src,opt,valid){
   const {kind,limit,mode,quality,color,lossy,scale,low}=opt
   const same=src.kind===kind,original={blob:src.file,w:src.w,h:src.h,original:true}
   if(same&&mode==='limit'&&fits(src.file,limit))return original
   const w=Math.max(1,Math.round(src.w*scale)),h=Math.max(1,Math.round(src.h*scale))
   const flatten=kind==='jpeg'&&src.alpha
   const canvas=flatten||scale!==1||lossy?draw(src.canvas,w,h,flatten?color:null):src.canvas
   const attempt=async q=>{
     if(!valid())throw Error('Отменено')
     const blob=await encode(canvas,'image/'+kind,q)
     return {blob,w,h}
   }
   if(kind==='png'){
     if(lossy)reduceColors(canvas)
     const png=await attempt()
     return same&&scale===1&&src.file.size<=png.blob.size?original:png
   }
   if(mode!=='limit'){
     const encoded=await attempt(mode==='auto'?.82:quality)
     return same&&mode==='auto'&&src.file.size<=encoded.blob.size?original:encoded
   }
   let left=low?5:72,right=97
   let best=await attempt(left/100)
   if(!fits(best.blob,limit))return best
   while(left<right){
     const q=Math.ceil((left+right)/2),next=await attempt(q/100)
     if(fits(next.blob,limit)){best=next;left=q}else right=q-1
   }
   return best
 }
 return {read,encode,compress,fits}
})()
