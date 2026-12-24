const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
const fs=require('node:fs/promises')
const {execFileSync}=require('node:child_process')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 const temp=await fs.mkdtemp(path.join(__dirname,'batch-test-'))
 try{
  const page=await browser.newPage({acceptDownloads:true,viewport:{width:1440,height:900}})
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const loc=s=>page.locator(s),click=s=>loc(s).click(),visible=s=>loc(s).waitFor({state:'visible'})
  await page.goto(pathToFileURL(path.resolve(__dirname,'index.html')).href)
  const images=await page.evaluate(()=>{
   const canvas=document.createElement('canvas');canvas.width=canvas.height=64
   const ctx=canvas.getContext('2d');ctx.fillStyle='#ffcb60';ctx.fillRect(0,0,32,64)
   const png=canvas.toDataURL().split(',')[1]
   canvas.width=canvas.height=768
   const data=ctx.createImageData(768,768);let seed=67
   for(let i=0;i<data.data.length;i+=4){for(let k=0;k<3;k++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data.data[i+k]=seed>>>24}data.data[i+3]=255}
   ctx.putImageData(data,0,0)
   return {png,jpg:canvas.toDataURL('image/jpeg',1).split(',')[1],small:canvas.toDataURL('image/jpeg',.1).split(',')[1]}
  })
  const png=Buffer.from(images.png,'base64'),jpg=Buffer.from(images.jpg,'base64'),small=Buffer.from(images.small,'base64')
  assert(jpg.length>500000&&small.length<499999)
  const pad=n=>Buffer.concat([small,Buffer.alloc(n-small.length)])
  const file=(name,buffer,mimeType='image/png')=>({name,buffer,mimeType})
  const files=[file('одинаковое.png',png),file('одинаковое.png',png),file('граница.jpg',pad(500000),'image/jpeg'),file('больше.jpg',pad(500001),'image/jpeg'),file('шум.jpg',jpg,'image/jpeg'),...Array.from({length:23},(_,i)=>file(i===0?'Очень длинное имя фотографии для проверки переноса строки '.repeat(2)+'.png':`фото-${i}.png`,png)),file('ошибка 1.jpg',Buffer.from('x'),'image/jpeg'),file('ошибка 2.png',Buffer.from([137,80,78,71,0]))]
  await loc('#file').setInputFiles(files);await click('#batchApply');await visible('#batchZip')
  assert.match(await loc('#batchSummary').textContent(),/28 из 30 готовы/)
  assert.equal(await loc('#batchProgress').getAttribute('value'),'30')
  assert.equal(await loc('#batchList [data-state=error]').count(),2)
  const [download]=await Promise.all([page.waitForEvent('download'),click('#batchZip')])
  const archive=path.join(temp,'series.zip'),out=path.join(temp,'out');await download.saveAs(archive);await fs.mkdir(out)
  assert.equal((await fs.stat(archive)).size,Number(await loc('#batchArchiveSize').getAttribute('data-bytes')))
  execFileSync('tar.exe',['-xf',archive,'-C',out])
  const names=await fs.readdir(out);assert.equal(names.length,28)
  assert(names.includes('одинаковое-копия.png')&&names.includes('одинаковое-копия (2).png'))
  for(const name of names){const bytes=await fs.readFile(path.join(out,name));assert(bytes.length<=500000,name);if(name.endsWith('.png'))assert.deepEqual(bytes,png,name)}
  assert.deepEqual(await fs.readFile(path.join(out,'граница-копия.jpg')),pad(500000))
  for(const name of ['больше-копия.jpg','шум-копия.jpg']){
   const bytes=await fs.readFile(path.join(out,name));assert.equal(bytes[0],255);assert.equal(bytes[1],216)
  }
  assert.equal(await loc('#batchList [data-state=ready] a').count(),28)
  const [individual]=await Promise.all([page.waitForEvent('download'),loc('#batchList [data-state=ready] a').nth(4).click()])
  assert.deepEqual(await fs.readFile(await individual.path()),await fs.readFile(path.join(out,'шум-копия.jpg')))
  await click('#batchRetry');await visible('#batchZip');assert.equal(await loc('#batchList [data-state=error]').count(),2)
  const firstError=loc('#batchList [data-state=error]').first();await firstError.getByRole('button',{name:/Повторить/}).click();await visible('#batchZip');assert.equal(await loc('#batchList [data-state=error]').count(),2)
  await firstError.getByRole('button',{name:/Удалить/}).click();await visible('#batchZip');assert.match(await loc('#batchSummary').textContent(),/28 из 29 готовы/)
  for(const width of [320,390,768,1440]){
   await page.setViewportSize({width,height:820});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Горизонтальная прокрутка '+width)
  }
  const summary=loc('#batchList summary').first();await summary.focus();await page.keyboard.press('Enter');assert(await summary.evaluate(el=>el.parentElement.open))
  await loc('#theme').selectOption('dark');assert.equal(await page.evaluate(()=>document.documentElement.style.colorScheme),'dark')
  await click('#batchClear');await page.evaluate(()=>localStorage.setItem('smekio-demo-fox','false'));await page.reload();assert(await loc('.fox').isHidden())
  await loc('#file').setInputFiles([file('прозрачный.png',png),file('другой.png',png)])
  await loc('#format').selectOption('jpeg');await click('#batchApply');await loc('#batchList [data-state=error]').first().waitFor();await loc('#batchRetry').waitFor()
  assert.equal(await loc('#batchList [data-state=error]').count(),2);assert.match(await loc('#batchList [data-state=error]').first().textContent(),/прозрачности/)
  await loc('#color').fill('#ff0000');await loc('#accept').check();await click('#batchRetry');await visible('#batchZip')
  assert.match(await loc('#batchSummary').textContent(),/2 из 2 готовы/)
  await loc('#batchList summary').first().click()
  assert(await loc('#batchList img').first().evaluate(async img=>{await img.decode();const c=document.createElement('canvas'),ctx=c.getContext('2d');ctx.drawImage(img,0,0);const [r,g,b,a]=ctx.getImageData(50,5,1,1).data;return r>235&&g<25&&b<25&&a===255}))
  await click('#batchClear');await loc('#format').selectOption('');await loc('#file').setInputFiles(files)
  await page.evaluate(()=>{document.querySelector('#batchApply').click();document.querySelector('#batchCancel').click()})
  await loc('#batchRetry').waitFor();assert.equal(await loc('#batchList [data-state=cancelled]').count(),30)
  await click('#batchRetry');await visible('#batchZip');assert.match(await loc('#batchSummary').textContent(),/28 из 30 готовы/)
  assert(await loc('.portrait').isHidden())
  await click('#batchClear');await loc('#file').setInputFiles([...files,file('31.png',png)])
  await page.evaluate(()=>{
   const observer=new MutationObserver(()=>{
    if(document.querySelector('#batchList [data-state=ready]')){observer.disconnect();document.querySelector('#batchCancel').click()}
   });observer.observe(document.querySelector('#batchList'),{attributes:true,subtree:true});document.querySelector('#batchApply').click()
  })
  await visible('#batchZip');const ready=await loc('#batchList [data-state=ready]').count();assert(ready>0&&ready<31)
  assert.match(await loc('#batchSummary').textContent(),/из 31 готовы/)
  assert.equal(await loc('#batchList [data-state=ready] a:not([hidden])').count(),ready)
  await click('#batchClear');await loc('#file').setInputFiles([file('прозрачный.png',png),file('ещё.png',png)])
  await loc('#pngMode').selectOption('max');await click('[data-mode=manual]');await click('#batchApply');await visible('#batchZip')
  await loc('#batchList summary').first().click()
  assert(await loc('#batchList img').first().evaluate(async img=>{await img.decode();const c=document.createElement('canvas'),ctx=c.getContext('2d');ctx.drawImage(img,0,0);return ctx.getImageData(50,5,1,1).data[3]===0}))
  await click('#batchClear');await click('[data-mode=limit]');await loc('#format').selectOption('')
  const dimensionFiles=[]
  for(const [width,height] of [[8192,1],[8193,1],[4000,4000],[4001,4000]]){
   const encoded=await page.evaluate(({width,height})=>{
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
    return canvas.toDataURL('image/jpeg',.1).split(',')[1]
   },{width,height})
   dimensionFiles.push(file(`${width}x${height}.jpg`,Buffer.from(encoded,'base64'),'image/jpeg'))
  }
  await loc('#file').setInputFiles(dimensionFiles);await click('#batchApply');await visible('#batchZip')
  assert.match(await loc('#batchSummary').textContent(),/2 из 4 готовы/)
  assert.deepEqual(await loc('#batchList li').evaluateAll(rows=>rows.map(row=>row.dataset.state)),['ready','error','ready','error'])
  for(const row of await loc('#batchList [data-state=error]').all())assert.match(await row.textContent(),/16 Мп и 8192/)
  await click('#batchClear')
  const large=await page.evaluate(()=>{
   const canvas=document.createElement('canvas');canvas.width=3000;canvas.height=2000
   const ctx=canvas.getContext('2d');ctx.fillStyle='#7799bb';ctx.fillRect(0,0,3000,2000)
   return canvas.toDataURL('image/jpeg',.9).split(',')[1]
  })
  const largeBuffer=Buffer.from(large,'base64')
  const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable')
  const heap=async()=> (await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='JSHeapUsedSize').value
  await cdp.send('HeapProfiler.collectGarbage');const before=await heap();let peak=before
  await loc('#file').setInputFiles(Array.from({length:30},(_,i)=>file(`large-${i}.jpg`,largeBuffer,'image/jpeg')))
  const start=performance.now(),sampler=setInterval(async()=>{try{peak=Math.max(peak,await heap())}catch{}},250)
  try{await click('#batchApply');await loc('#batchZip').waitFor({timeout:120000})}finally{clearInterval(sampler)}
  assert.match(await loc('#batchSummary').textContent(),/30 из 30 готовы/)
  assert.equal(await loc('#batchList img[src]').count(),0,'closed previews must not decode together')
  const elapsed=performance.now()-start
  await click('#batchClear');await cdp.send('HeapProfiler.collectGarbage');const after=await heap();await cdp.detach()
  console.log(`30 × 6 Мп: ${elapsed.toFixed(0)} мс; JS heap before/peak/after ${[before,peak,after].map(n=>(n/1048576).toFixed(1)).join('/')} МиБ (без буферов декодера и Canvas)`)
  assert.deepEqual(errors,[])
  console.log('PASS: 30 файлов, 28 копий, ZIP извлечён tar, фактические размеры, совпадение имён, повтор/удаление/отмена, PNG → JPG, 320/390/768/1440, клавиатура, тема, отключение героя, без HTTP и ошибок страницы')
 }finally{await browser.close();await fs.rm(temp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})



