const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs/promises')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
const {chromium,firefox,webkit}=require('playwright')
const local=pathToFileURL(path.resolve(__dirname,'../workshop/index.html')).href
async function image(page,color,w,h,type='image/jpeg',transparent=false){
 const url=await page.evaluate(([color,w,h,type,transparent])=>{
  const c=document.createElement('canvas');c.width=w;c.height=h
  const g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,w,h)
  if(transparent)g.clearRect(0,0,w/2,h)
  return c.toDataURL(type,.95)
 },[color,w,h,type,transparent])
 return {name:'снимок.jpg',mimeType:type,buffer:Buffer.from(url.split(',')[1],'base64')}
}
function render(disk,n){
 const ppm=execFileSync('pdftoppm',['-f',String(n),'-l',String(n),'-singlefile','-scale-to','297',disk])
 const header=/^P6\s+(\d+) (\d+)\s+255\s/.exec(ppm.toString('latin1',0,40))
 const w=Number(header[1]),h=Number(header[2])
 return {w,h,color(x,y){
  const i=header[0].length+3*(y*w+x)
  return [...ppm.subarray(i,i+3)].map(v=>v>128?1:0).join('')
 }}
}
async function run(browser,url,width){
 const page=await browser.newPage({viewport:{width,height:width===320?568:880},hasTouch:width<500,reducedMotion:'reduce'})
 const errors=[]
 page.setDefaultTimeout(8000)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',r=>{if(/^https?:/.test(r.url())&&(!r.url().startsWith(new URL(url).origin+'/')||r.method()!=='GET'))errors.push(r.url())})
 await page.goto(url)
 await page.getByRole('button',{name:/^Фото в PDF/}).press('Enter')
 const own=page.getByRole('link',{name:/Выбрать свои фото/})
 assert(await own.isVisible(),'В мастерской отсутствует вход в сборку PDF из своих фото')
 await own.press('Enter')
 const frame=page.frameLocator('#pdfFrame')
 const el=s=>frame.locator(s),click=s=>el(s).click()
 await el('#choose').waitFor()
 const fitScreen=async()=>assert(await el('body').evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Горизонтальная прокрутка')
 await fitScreen()
 const shot=async label=>{if(process.env.PDF_SHOTS)await page.screenshot({path:'test-results/pdf-'+width+'-'+label+'.png'})}
 await shot('empty')
 const red=await image(page,'#ef0000',400,300),blue=await image(page,'#0000ef',300,400)
 const input=files=>el('#file').setInputFiles(files)
 const download=async()=>{
  const [file]=await Promise.all([page.waitForEvent('download'),click('#save')])
  const disk=await file.path()
  assert.equal(file.suggestedFilename(),'smekio.pdf')
  assert.equal((await fs.stat(disk)).size,Number(await el('#size').getAttribute('data-bytes')))
  return disk
 }
 await input([red,blue])
 await click('#build')
 const disk=await download()
 assert.equal(await el('#status').textContent(),'','Статус обработки после сборки')
 const info=execFileSync('pdfinfo',[disk],{encoding:'utf8'})
 assert.match(info,/Pages:\s+2/)
 const first=render(disk,1)
 assert.equal(first.color(148,105),'100')
 assert.equal(first.color(148,5),'111')
 assert.equal(first.color(148,12),'100')
 assert.equal(render(disk,2).color(105,148),'001')
 assert.equal(await el('#pages li').count(),2,'Два снимка должны быть видны в списке')
 await fitScreen();await shot('ready')
 await page.locator('#leavePdf').click()
 await own.click()
 assert.deepEqual(await fs.readFile(await download()),await fs.readFile(disk))
 await el('#pages li').last().getByRole('button',{name:/Выше/}).press('Enter')
 assert(await el('#save').isHidden())
 await el('#pages li').first().getByRole('button',{name:/Повернуть/}).click()
 if(!await el('#orientation').isVisible())await click('#settings summary')
 await el('#orientation').selectOption('portrait')
 await el('#margin').selectOption('0')
 await click('#build')
 const moved=render(await download(),1)
 assert(moved.w<moved.h)
 assert.equal(moved.color(105,148),'001')
 await el('#pages li').first().getByRole('button',{name:/Посмотреть/}).click()
 await click('#zoom')
 await click('#next')
 await page.keyboard.press('Escape')
 await el('#format').selectOption('photo')
 assert(await el('#margin').isHidden())
 await click('#build')
 const fit=render(await download(),1)
 assert.equal(fit.w,297);assert(Math.abs(fit.h-223)<=1)
 assert.equal(fit.color(2,2),'001')
 await el('#format').selectOption('a4')
 assert.equal(await el('#margin').inputValue(),'0')
 const clear=async()=>{await click('#clear');await click('#confirmClear')}
 await clear()
 const invalid={...red,buffer:Buffer.from('not a photo')}
 await input([red,invalid,blue])
 await el('#pages [data-state=error]').waitFor()
 await el('#pages li').nth(1).getByRole('button',{name:/Повторить/}).click()
 await click('#build')
 await click('#skip')
 await download()
 assert.match(await el('#size').innerText(),/2 страницы из 3/)
 await el('#pages li').nth(1).getByRole('button',{name:/Удалить/}).click()
 assert(await el('#save').isHidden())
 await clear()
 const png=await image(page,'#ef0000',400,300,'image/png',true)
 await input([png])
 await el('#accept').waitFor()
 assert(await el('#build').isDisabled())
 await el('#accept').check()
 await click('#build')
 const white=render(await download(),1)
 assert.equal(white.color(40,148),'111')
 assert.equal(white.color(150,148),'100')
 await clear()
 await input([red,blue])
 await el('#build:enabled').waitFor()
 await el('#build').evaluate(b=>{b.click();document.querySelector('#cancel').click()})
 await el('#build:enabled').waitFor()
 assert(await el('#save').isHidden())
 await click('#build');await download()
 if(width===390){
  await el('#pages li').first().getByRole('button',{name:/Повернуть/}).click()
  await el('body').evaluate(()=>{
   const original=HTMLCanvasElement.prototype.toBlob
   HTMLCanvasElement.prototype.toBlob=function(cb,...args){
    HTMLCanvasElement.prototype.toBlob=original
    original.call(this,blob=>{window.continueEncoding=()=>cb(blob)},...args)
   }
  })
  let downloads=0
  page.on('download',()=>downloads++)
  await click('#build')
  const tool=page.frames().find(f=>f.url().includes('/photo-pdf/'))
  await tool.waitForFunction(()=>window.continueEncoding)
  await page.locator('#leavePdf').click()
  await tool.evaluate(()=>window.continueEncoding())
  await tool.waitForFunction(()=>!!document.querySelector('#save').getAttribute('href'),null,{polling:100})
  await own.click()
  assert.equal(downloads,0)
  await download()
  assert.equal(downloads,1)
 }
 await fitScreen()
 assert.deepEqual(errors,[])
 await page.close()
 console.log(width,'PASS')
}
;(async()=>{
 const {SMEKIO_BROWSER:only,SMEKIO_WIDTH:single}=process.env
 if(process.argv.includes('--preview')){
  const browser=await chromium.launch({channel:'chrome'})
  try{await run(browser,'http://127.0.0.1:4338/docs/brand/workshop/index.html',390)}finally{await browser.close()}
  return
 }
 const server=await (await import('vite')).createServer({server:{host:'127.0.0.1',port:4346,strictPort:true,hmr:false}})
 await server.listen()
 try{
  for(const [name,engine] of Object.entries({chrome:chromium,firefox,webkit})){
   if(only&&only!==name)continue
   console.log(name)
   const browser=await engine.launch(name==='chrome'?{channel:'chrome'}:{})
   try{
    if(name==='chrome'&&!single)await run(browser,local,1440)
    for(const w of single?[Number(single)]:[320,390,768,1440])
     await run(browser,'http://127.0.0.1:4346/docs/brand/workshop/index.html',w)
   }finally{await browser.close()}
  }
 }finally{await server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
