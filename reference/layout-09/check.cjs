const {chromium} = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

async function check(browser, width, height) {
  const page = await browser.newPage({viewport:{width,height}, hasTouch: width < 1000})
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => { if (!r.url().startsWith('file:')) errors.push(r.url()) })
  page.setDefaultTimeout(10000)
  const button = name => page.getByRole('button',{name,exact:true})
  const click = name => width < 1000 ? button(name).tap() : button(name).click()
  const main = page.getByRole('main')
  const view = async name => {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name+' overflow '+width)
    for (const b of await page.getByRole('button').all()) {
      const box = await b.boundingBox()
      assert(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x+box.width <= width+1, name+' button '+await b.innerText())
    }
    if (process.env.SMEKIO_SHOTS) {
      await page.screenshot({path:path.join(process.env.SMEKIO_SHOTS,width+'-'+name+'.png'),fullPage:true})
    }
  }
  await page.goto(pathToFileURL(path.join(__dirname,'index.html')).href)
  assert(await page.locator('img[alt*="Ниша"]').evaluate(e=>e.naturalWidth > e.naturalHeight && e.naturalHeight>0))
  assert(await button('Сохранить').isVisible(), 'Из редактора отсутствует переход в чистое превью')
  const marks = async () => {
    const text = await main.innerText()
    for (const s of ['94 см','150 см','Здесь плинтус']) assert(text.includes(s),s)
  }
  await marks()
  await view('photo')
  await click('Изменить ширину')
  const widthInput = page.getByLabel('Длина по рулетке')
  await widthInput.fill('12 345,6')
  await click('мм')
  await view('long')
  assert((await main.innerText()).includes('12 345,6 мм'))
  for (const name of ['Отмена','Готово']) {
    const b = await button(name).boundingBox()
    assert(b.y>=0 && b.y+b.height<=height,'Скрыто действие '+name)
  }
  await click('Отмена')
  await marks()
  await click('Изменить ширину')
  await widthInput.fill('940')
  await click('мм')
  await click('Готово')
  assert((await main.innerText()).includes('940 мм'))
  await click('Изменить ширину')
  await click('см')
  await widthInput.fill('94')
  await widthInput.press('Enter')
  await marks()
  await click('Сохранить')
  await marks()
  await view('preview')
  await click('Проверить, поместится ли мебель')
  const field = page.getByLabel('Глубина, см',{exact:true})
  const next = button('Продолжить')
  assert.equal(await field.inputValue(),'')
  assert(await next.isDisabled())
  await view('empty')
  for (const v of ['0','-1','abc','50','']) {
    await field.fill(v)
    assert.equal(await next.isEnabled(),v==='50')
    assert.equal(await button('Ввести 50 см').isVisible(),v==='')
    assert(await page.getByText('Измерьте от задней стенки до переднего края').isVisible())
  }
  await click('Ввести 50 см')
  await click('Продолжить')
  for (const [w,verdict] of [[93,'Не хватает 1 см'],[92,'Впритык'],[90,'Останется 2 см']]) {
    if(w!==93) await click(w+' см')
    const text = await main.innerText()
    assert(text.includes(verdict),text)
    assert(text.includes('92 × 48 × 149 см'))
    for(const [name,h] of [['Вид спереди',150],['Вид сверху',50]]) {
      const drawing = page.getByRole('img',{name})
      assert(await drawing.isVisible())
      // boundingBox в Chrome включает обводку. Сравниваем сами размерные контуры.
      const ratios = await drawing.locator('rect').evaluateAll(rects=>rects.map(rect=>{
        const {width,height} = rect.getBoundingClientRect()
        return width/height
      }))
      assert(Math.abs(ratios[0]-94/h)<0.001,'Искажена ниша, '+name)
      assert(Math.abs(ratios[1]-w/(h===150?80:44))<0.001,'Искажён комод, '+name)
    }
    await view('result-'+w)
  }
  await click('Назад к фото')
  await marks()
  await click('Сохранить')
  await click('Проверить, поместится ли мебель')
  await field.fill('51')
  await click('Продолжить')
  assert.match(await main.innerText(),/94 × 51 × 150 см/)
  assert.match(await main.innerText(),/92 × 49 × 149 см/)
  await click('Изменить глубину')
  await field.fill('2')
  assert(await next.isDisabled())
  await field.fill('45,5')
  await click('Продолжить')
  assert.match(await main.innerText(),/Не хватает 0,5 см по глубине/)
  assert.match(await main.innerText(),/92 × 43,5 × 149 см/)
  assert.deepEqual(errors,[])
  await page.close()
  console.log('PASS',width,height)
}
;(async()=>{
  const browser = await chromium.launch({channel:'chrome'})
  try {
    for(const [w,h] of [[768,1024],[320,568],[390,844],[1440,900]]) await check(browser,w,h)
  } finally {await browser.close()}
})().catch(err=>{console.error(err); process.exitCode=1})
