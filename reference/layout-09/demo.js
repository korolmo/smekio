// Локальный макет с тремя комодами и одной нишей. Значения храним в мм.
const el = selector => document.querySelector(selector)
const all = selector => document.querySelectorAll(selector)
const titles = { photo: 'Размеры на фото', changeWidth: 'Ширина ниши',
  preview: 'Готовое фото', confirm: 'Подтверждение замеров', result: 'Поместится?' }
const widthInput = el('#width')
const depth = el('#depth')
const units = { 'мм': 1, 'см': 10, 'м': 1000 }
const fmt = n => n.toLocaleString('ru-RU', {maximumFractionDigits: 3})
let saved = { value:'94', unit:'см' }
let unit = 'см'
let choice = 93

function positive(s) {
  const clean = s.trim().replace(/^(\d{1,3})[ \u00a0](\d{3})(?=[.,]|$)/, '$1$2').replace(',', '.')
  return /^\d{1,6}(\.\d{1,3})?$/.test(clean) && Number(clean)>0 ? Number(clean) : null
}

function select(group, text) {
  for (const b of all(group+' .tabs button')) b.setAttribute('aria-pressed', b.textContent === text)
}

function draft() {
  const n = positive(widthInput.value)
  el('.horizontal').textContent = n ? widthInput.value.trim()+' '+unit : '—'
  el('button[type=submit]').disabled = !n
  select('#changeWidth',unit)
}

function validate() {
  const d = positive(depth.value)
  const empty = !depth.value.trim()
  const wrongWidth = positive(saved.value)*units[saved.unit] !== 940
  const reason = wrongWidth ? 'Пример рассчитан на ширину 94 см. Вернитесь к фото и укажите 94 см.' :
    empty ? 'Укажите глубину для расчёта.' : !d ? 'Введите число больше нуля.' :
    d<=2 ? 'Для двух зазоров по 1 см нужно больше места.' :
    d>1000 ? 'Для примера введите глубину до 1 000 см.' : ''
  el('#message').textContent = reason
  el('#example').hidden = !empty
  el('[data-go=result]').disabled = !!reason
  depth.setAttribute('aria-invalid', !empty && !wrongWidth && !!reason)
}

function show(name) {
  document.body.dataset.view = name
  for(const section of all('section')) section.hidden = section.id !== name && !(name==='result' && section.id==='views')
  el('figure').hidden = name==='result'
  el('#back').hidden = !['confirm','result'].includes(name)
  el('h1').textContent = titles[name]
  el('.horizontal').textContent = el('#widthText').textContent = el('#confirmedWidth').textContent = saved.value+' '+saved.unit
  if (name==='changeWidth') {
    unit = saved.unit
    widthInput.value = saved.value
    draft()
    widthInput.select()
  } else {
    if(name==='confirm') validate()
    if(name==='result') renderResult()
    el('h1').focus({preventScroll:true})
  }
  window.scrollTo(0,0)
}

function diagram(title, h, itemH, top, color) {
  const y = top ? (h-itemH)/2 : h-itemH
  const x = (94-choice)/2
  return '<h3>'+title+'</h3><svg role="img" aria-label="'+title+'" viewBox="-20 -20 134 '+(h+40)+'">'+
    '<rect width="94" height="'+h+'" fill="#f3f5ff" stroke="#394a72"/>'+
    '<rect x="'+x+'" y="'+y+'" width="'+choice+'" height="'+itemH+'" fill="'+color+'" fill-opacity=".14" stroke="'+color+'"/>'+
    '<path d="M0 -4v-8 M0 -8h94 M94 -4v-8 M100 0h8 M104 0v'+h+' M100 '+h+'h8" stroke="#536282" stroke-width=".7"/>'+
    '<text x="47" y="-11">94 см</text><text transform="translate(113 '+h/2+') rotate(-90)">'+fmt(h)+' см</text>'+
    '<text x="47" y="'+(y+itemH/2+2)+'">'+choice+' × '+itemH+'</text></svg>'
}

function renderResult() {
  const d = positive(depth.value)
  const remaining = Math.min(92-choice,Math.round((d-46)*1000)/1000)
  const axis = remaining < 92-choice ? 'по глубине' : 'по ширине'
  const color = remaining<0 ? '#b23129' : remaining===0 ? '#895000' : '#126447'
  const verdict = el('.verdict')
  verdict.style.color = color
  verdict.textContent = (remaining<0 ? 'Не хватает '+fmt(-remaining)+' см' :
    remaining===0 ? 'Впритык, остаток 0 см' : 'Останется '+fmt(remaining)+' см')+' '+axis
  select('#result',choice+' см')
  el('#niche').textContent = '94 × '+fmt(d)+' × 150 см'
  el('#dresser').textContent = choice+' × 44 × 80 см'
  el('#limit').textContent = '92 × '+fmt(d-2)+' × 149 см'
  el('#front').innerHTML = diagram('Вид спереди',150,80,false,color)
  el('#above').innerHTML = diagram('Вид сверху',d,44,true,color)
}

for(const b of all('[data-go]')) b.onclick = () => show(b.dataset.go)
el('#change').onclick = () => show('changeWidth')
widthInput.oninput = draft
for(const b of all('#changeWidth .tabs button')) b.onclick = () => { unit=b.textContent; draft() }
el('form').onsubmit = event => {
  event.preventDefault()
  if(!positive(widthInput.value)) return
  saved = {value:widthInput.value.trim(),unit}
  show('photo')
}
el('form').onkeydown = event => { if(event.key==='Escape') show('photo') }
depth.oninput = validate
el('#example').onclick = () => { depth.value='50'; validate(); depth.focus() }
for(const b of all('#result .tabs button')) b.onclick = () => { choice=parseInt(b.textContent,10); renderResult() }
show('photo')
