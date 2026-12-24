const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const path=require('node:path')
const source=['pdf.js','photo.js'].map(file=>fs.readFileSync(path.join(__dirname,file),'utf8')).join('\n')
const {Pdf,inspect}=vm.runInNewContext(source+'\n;({Pdf,inspect:globalThis.inspect})',{Blob})
test('A4, minimum margins and letterboxing',()=>{
 const box=Pdf.layout(400,300)
 assert.equal(box.width,297);assert.equal(box.height,210)
 assert.equal(box.h,190);assert.equal(box.y,10)
 assert(Math.abs(box.w-253.33333)<.0001)
 assert.equal(Pdf.layout(40,40).width,210)
})
test('forced portrait, landscape and no margins',()=>{
 const b=Pdf.layout(400,300,{orientation:'portrait',margin:0})
 assert.equal(b.width,210);assert.equal(b.h,157.5)
 assert.equal(Pdf.layout(20,30,{orientation:'landscape'}).width,297)
})
test('fit to photo, no cropping',()=>{
 const b=Pdf.layout(200,300,{format:'photo'})
 assert.equal(b.width,198);assert.equal(b.height,297);assert.equal(b.x,0)
 assert.throws(()=>Pdf.layout(8192,1,{format:'photo'}),/A4/)
})
test('encoded data budget, exactly at limit and one extra byte',()=>{
 assert.equal(Pdf.addSize(67108860,4),67108864)
 assert.throws(()=>Pdf.addSize(67108860,5),/64 МиБ/)
})
function png(w,h,animation=false){
 const buf=Buffer.alloc(64)
 Buffer.from('89504e470d0a1a0a0000000d49484452','hex').copy(buf)
 buf.writeUInt32BE(w,16);buf.writeUInt32BE(h,20)
 buf.write(animation?'acTL':'IDAT',37)
 return new Uint8Array(buf).buffer
}
test('reject oversized or animated input before decode',()=>{
 assert.equal(inspect(png(4000,4000)).w,4000)
 assert.equal(inspect(png(8192,1)).h,1)
 for(const data of [png(4001,4000),png(8193,1),png(0,20)])assert.throws(()=>inspect(data),/16 Мп/)
 assert.throws(()=>inspect(png(1,1,true)),/нимац/)
 assert.throws(()=>inspect(new ArrayBuffer(4)),/JPG/)
})
test('animated WebP and truncated JPEG',()=>{
 const webp=Buffer.alloc(36)
 webp.write('RIFF');webp.writeUInt32LE(28,4);webp.write('WEBPVP8X',8);webp.writeUInt32LE(10,16);webp[20]=2
 assert.throws(()=>inspect(new Uint8Array(webp).buffer),/нимац/)
 assert.throws(()=>inspect(Uint8Array.from([255,216,255,225,255,255]).buffer),/JPG/)
})
