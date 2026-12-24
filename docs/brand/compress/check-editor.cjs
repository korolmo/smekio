const { chromium, firefox, webkit } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const port = Number(process.env.SMEKIO_INTEGRATION_PORT || 4339)
const base = 'http://127.0.0.1:'+port
;(async () => {
 const server = await (await import('vite')).createServer({server:{host:'127.0.0.1',port,strictPort:true}})
 await server.listen()
 const engines={chrome:chromium,firefox,webkit}
 try {
 for(const [name,engine] of Object.entries(engines)){
  if(process.env.SMEKIO_BROWSER && process.env.SMEKIO_BROWSER!==name)continue
  const browser=await engine.launch(name==='chrome'?{channel:'chrome'}:{})
  try{
  for(const viewport of [{width:1440,height:940},{width:390,height:844},{width:320,height:568}]){
   if(process.env.SMEKIO_WIDTH && Number(process.env.SMEKIO_WIDTH)!==viewport.width)continue
   const page = await browser.newPage({viewport,acceptDownloads:true,...(name==='firefox'?{}:{isMobile:viewport.width<400}),hasTouch:viewport.width<400,reducedMotion:'reduce'})
   const errors=[];page.on('pageerror',error=>errors.push(error.message))
   const external=[];page.on('request',req=>{if(/^https?:/.test(req.url())&&(!req.url().startsWith(base+'/')||req.method()!=='GET'))external.push(req.url())})
   await page.goto(base+'/docs/brand/workshop/index.html')
   await page.locator('#own').focus();await page.keyboard.press('Enter')
   await page.waitForURL('**/compress/index.html')
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   const loc=s=>page.locator(s),click=s=>loc(s).click(),visible=s=>loc(s).waitFor({state:'visible'})
   const editor=page.frameLocator('#editorFrame'), inside=s=>editor.locator(s)
   async function file(name,width,height,type='image/png',color='#cc4020',transparent=false){
    const data=await page.evaluate(({width,height,type,color,transparent})=>{
     const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
     const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,transparent?width/2:width,height)
     return canvas.toDataURL(type).split(',')[1]
    },{width,height,type,color,transparent})
    return {name,mimeType:type,buffer:Buffer.from(data,'base64')}
   }
   async function resolution(value){
    await inside('#photo').waitFor({state:'visible'});await inside('#resolution').filter({hasText:value}).waitFor({state:'visible'})
   }
   async function mark(){
    await inside('#keyboard-add').click();await inside('#value').fill('94');await inside('#value').press('Enter')
    await editor.getByRole('listitem').filter({hasText:'94 см'}).waitFor({state:'visible'})
   }
   async function download(selector){
    const [download]=await Promise.all([page.waitForEvent('download'),selector.click()]);return fs.readFile(await download.path())
   }
   const one=await file('one.png',640,480,'image/png','#cc4020',true)
   await loc('#file').setInputFiles(one);await click('#apply');await visible('#save')
   await loc('#zoom').focus();await page.keyboard.press('Enter')
   assert.equal(await loc('#zoom').textContent(),'Вписать')
   await page.setViewportSize({width:viewport.width===320?390:320,height:viewport.height})
   await loc('#zoom').focus();await page.keyboard.press('Enter');await page.setViewportSize(viewport)
   assert.equal(await loc('#zoom').textContent(),'100%')
   await page.waitForFunction(()=>{
    const frame=document.querySelector('#frame'),view=document.querySelector('#view')
    return frame.clientWidth>0&&frame.clientWidth<=view.clientWidth&&frame.clientHeight<=view.clientHeight
   }).catch(async error=>{console.error(await page.evaluate(()=>['#frame','#view','#zoom'].map(s=>{const el=document.querySelector(s);return [s,el.clientWidth,el.clientHeight,el.scrollWidth,el.scrollHeight,el.className]})));throw error})
   const original=await download(loc('#save'));assert.deepEqual(original,one.buffer)
   await click('#continue');await resolution('640 × 480 px');await mark()
   await inside('#save').click();await inside('#format').selectOption('image/png')
   await inside('#download:not([disabled])').waitFor({state:'visible'})
   const exportStatus=await inside('#export-status').textContent()
   const previewBytes=await inside('#export-image').evaluate(async img=>Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer())))
   const exported=await download(inside('#download')).catch(async error=>{console.error('Export after click:',await inside('#export-status').textContent(),await inside('#export-image').getAttribute('src'));throw error});assert.equal(exported[0],137);assert.notDeepEqual(exported,original);assert.deepEqual(exported,Buffer.from(previewBytes))
   assert(exportStatus.includes(exported.length.toLocaleString('ru-RU')+' байт'))
   assert(exported.length<=500000)
   assert.equal(await inside('#export-image').evaluate(img=>{const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);return ctx.getImageData(c.width-1,c.height-1,1,1).data[3]}),0)
   assert(await inside('html').evaluate(el=>el.scrollWidth<=el.clientWidth))
   await click('#editorReturn');assert.deepEqual(await download(loc('#save')),original)
   await click('#continue');await editor.getByRole('listitem').filter({hasText:'94 см'}).waitFor({state:'visible'})
   await click('#editorReturn');await click('#clear')
   const webp=await file('two.webp',320,240,'image/webp'),large=await file('three.png',3000,2000)
   assert.equal(webp.buffer.subarray(8,12).toString(),'WEBP','browser fixture must actually be WebP')
   await loc('#file').setInputFiles([webp,large]);await click('#batchApply');await visible('#batchZip')
   const archive=await download(loc('#batchZip'))
   await page.getByRole('button',{name:'Нанести размеры two.webp'}).click();await visible('#convert');await click('#return')
   assert.equal(await loc('#editorDialog').isVisible(),false)
   const dismiss=page.waitForEvent('dialog').then(dialog=>dialog.dismiss())
   await page.getByRole('button',{name:'Нанести размеры three.png'}).click();await dismiss
   await editor.getByRole('listitem').filter({hasText:'94 см'}).waitFor({state:'visible'})
   await click('#editorReturn')
   const accept=page.waitForEvent('dialog').then(dialog=>dialog.accept())
   await page.getByRole('button',{name:'Нанести размеры three.png'}).click();await accept;await resolution('2449 × 1632 px')
   await mark();await click('#editorReturn')
   await page.getByRole('button',{name:'Нанести размеры two.webp'}).click();await visible('#convert')
   page.once('dialog',dialog=>dialog.accept());await click('#convert');await resolution('320 × 240 px');await mark()
   await click('#editorReturn');await page.getByRole('button',{name:'Нанести размеры two.webp'}).click();await click('#convert')
   await editor.getByRole('listitem').filter({hasText:'94 см'}).waitFor({state:'visible'});await click('#editorReturn')
   assert.deepEqual(await download(loc('#batchZip')),archive)
   await click('#batchClear')
   const oversized=await file('large.jpg',320,240,'image/jpeg')
   oversized.buffer=Buffer.concat([oversized.buffer,Buffer.alloc(20*1024*1024)])
   await loc('#file').setInputFiles(oversized)
   await loc('[data-limit="custom"]').click();await loc('#custom').fill('30000')
   await click('#apply');await visible('#save')
   await click('#continue')
   await inside('#status').filter({hasText:'20 МиБ'}).waitFor({state:'visible'})
   await editor.getByRole('listitem').filter({hasText:'94 см'}).waitFor({state:'visible'})
   await click('#editorReturn');assert.equal(Number(await loc('#after').getAttribute('data-bytes')),oversized.buffer.length)
   await click('#clear')
   const portrait=await file('portrait.jpg',120,80,'image/jpeg')
   const exif=Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000','hex')
   portrait.buffer=Buffer.concat([portrait.buffer.subarray(0,2),exif,portrait.buffer.subarray(2)])
   await loc('#file').setInputFiles(portrait);await click('#apply');await visible('#save')
   const replace=page.waitForEvent('dialog').then(dialog=>dialog.accept())
   await click('#continue');await replace;await resolution('80 × 120 px')
   await click('#editorReturn');assert.deepEqual(await download(loc('#save')),portrait.buffer)
   assert.deepEqual(errors,[]);assert.deepEqual(external,[])
   console.log('PASS',name,viewport.width, 'одиночная копия, экспорт, возвращение, серия, WebP, отмена замены, уменьшение, ZIP')
   await page.close()
  }
  }finally{await browser.close()}
 }
 } finally { await server.close() }
})().catch(error=>{console.error(error);process.exitCode=1})
