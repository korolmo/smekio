const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});try{
const p=await b.newPage({viewport:{width:1270,height:910},acceptDownloads:true});let errors=[];p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
await p.goto(require('node:url').pathToFileURL(path.resolve('outputs/smekio.html')).href);
const check=async(str)=>assert.equal(await p.locator('#status').textContent(),str);
const snap=async n=>p.screenshot({path:'work/'+n+'.png',fullPage:true});
await snap('smekio-desktop');await check('Помещается');assert.deepEqual(await p.locator('#diff b').allTextContents(),['+8 см','+6 см','+25 см']);
let save=p.waitForEvent('download',{timeout:3500});await p.click('#save');await (await save).saveAs('work/export.png');
await p.click('[data-p="1"]');await check('Не помещается');await p.locator('#scene').screenshot({path:'work/chest.png'});
assert.match(await p.innerText('#maxsize'),/до 94 см/);
await p.fill('#gap','48');assert.match(await p.innerText('#maxsize'),/слишком мало/);
await p.fill('#gap','');assert.equal(await p.innerText('#maxsize'),'');
await p.fill('#gap','1,5');assert.match(await p.innerText('#maxsize'),/до 93 см/);
await p.fill('#gap','1');await p.click('#rotate');await check('Не помещается');await p.locator('#scene').screenshot({path:'work/turned.png'});await p.click('#rotate');
await p.fill('#item0','93.9');await check('Помещается');assert.equal(await p.locator('#diff b').first().textContent(),'+0,1 см');await p.fill('#item0','95');await check('Не хватает запаса');await p.fill('#item0','96');await check('Не хватает запаса');
await p.fill('#item0','94');await check('Впритык по расчёту');
await p.fill('#item0','93,9');await check('Помещается');
await p.fill('#gap','-1');await check('Проверьте размеры');assert(await p.locator('#save').isDisabled());
await p.fill('#gap','0');await check('Помещается');await p.fill('#niche0','');await check('Проверьте размеры');
await p.click('#reset');await check('Не помещается');
await p.click('[data-p="2"]');await check('Впритык по расчёту');
for(const w of [320,360,390,760,768,860,1024,1440]){await p.setViewportSize({width:w,height:820});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'width '+w);if(w===390)await snap('smekio-mobile')}
assert.deepEqual(errors,[]);console.log('PASS');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})

