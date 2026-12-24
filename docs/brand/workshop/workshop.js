const $ = s => document.querySelector(s)
const tasks = [
 {name:'Сжать фото',sub:'Вес в КБ или МБ',terms:'500 кб уменьшить вес лимит анкета сжатие',color:'#385ae0',icon:'M3 3l7 7H4m6 0V4m11 17-7-7h6m-6 0v6',
  head:'Сжать фото до ',key:'500 КБ',about:'Для анкеты нужен файл до 500 КБ. Уменьшим вес фотографии, сохранив её ширину и высоту.',start:'Сжать на примере',end:'Фото весит ',value:'487 КБ',info:'Фотография укладывается в лимит анкеты. Размер остался прежним — 2400 × 1600 пикселей.',from:'5,8 МБ',to:'487 КБ',pose:'показывает снимок маяка',pos:'0 0'},
 {name:'Размеры на фото',sub:'Линии и подписи',terms:'измерить замер рулетка длина нанести размеры разметка',color:'#ec7922',icon:'M3 15 15 3l6 6L9 21Zm9-9 3 3m-6 0 2 2m-5 1 3 3',
  head:'Подписать длину ',key:'на фото',about:'Вы измерили парусник и знаете его длину. Покажем, где провести линию и подписать значение вручную.',start:'Отметить 6 м',end:'Длина парусника — ',value:'6 м',info:'На снимке появилась размерная линия. Значение ввёл человек по своему замеру.',from:'Парусник',to:'6 м',pose:'растягивает рулетку',pos:'center'},
 {name:'Фото в PDF',sub:'Один документ',terms:'пдф собрать объединить три снимка документы',color:'#ed5059',icon:'M6 3h8l5 5v13H6Zm8 0v6h5M9 13h7m-7 4h5',
  head:'Собрать фото в ',key:'один PDF',about:'Три фотографии нужно отправить одним файлом. Разместим каждую на своей странице в выбранном порядке.',start:'Собрать PDF',end:'Готов документ на ',value:'3 страницы',info:'Все снимки собраны в один PDF. Порядок фотографий сохранился.',from:'3 фото',to:'1 PDF',pose:'собирает три снимка со скрепкой',pos:'100% 0'},
 {name:'Изменить размер и формат',sub:'Пиксели, JPG, PNG',terms:'ширина 1200 px высота пикселей webp изменить размер и формат конвертировать',color:'#119b87',icon:'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5m5-8h8v8H8Z',
  head:'Задать ширину ',key:'1200 пикселей',about:'Для сайта уменьшим ширину фотографии вдвое. Высоту подберём пропорционально, без обрезки краёв.',start:'Изменить ширину',end:'Новый размер — ',value:'1200 × 800',info:'Ширина и высота уменьшились вдвое. В кадре осталось всё, что было на снимке.',from:'2400 px',to:'1200 px',pose:'выглядывает из бирюзовой рамки',pos:'0 100%'},
 {name:'Скрыть данные',sub:'Лица и номера',terms:'замазать номер скрыть адрес личные данные закрыть лицо',color:'#884ce1',icon:'M2 12Q12 -1 22 12 12 25 2 12ZM4 21 20 3',
  head:'Скрыть номер ',key:'на фото',about:'Перед публикацией закроем номер на снимке непрозрачной полосой. Остальная часть фотографии сохранится.',start:'Закрыть номер',end:'Номер ',value:'скрыт',info:'На копии номер закрыт непрозрачной полосой. Исходная фотография осталась без изменений.',from:'А 042',to:'▰▰▰',pose:'держит щит с замком',pos:'100% 100%'}
]
const save = (key,value) => {try{localStorage.setItem('smekio-demo-'+key, JSON.stringify(value))}catch{}}
const get = (key,fallback) => {try{return JSON.parse(localStorage.getItem('smekio-demo-'+key))??fallback}catch{return fallback}}
let fav=get('fav',[]), recent=get('recent',[]), active=0, mode=0, done=false
const input=$('[type=search]'), panel=$('section'), art=$('.fox'), prefs=$('details')
const modes=[...document.querySelectorAll('.categories button'),$('#recent'),$('#favorites')]
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
function stopFoxMotion(){
 for(const animation of art.getAnimations()) animation.cancel()
}
reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches)stopFoxMotion()})
function scene(i,finished=false){
 const own=$('#own')
 own.hidden=![0,2].includes(i)||finished
 own.href=i===2?'../photo-pdf/index.html':'../compress/index.html'
 own.textContent=i===2?'Выбрать свои фото →':'Сжать своё фото →'
 active=i
 done=finished
 const t=tasks[i]
 for(const [j,card] of cards.entries()) card.firstElementChild.setAttribute('aria-pressed',j===i)
 panel.classList.toggle('done',done)
 $('#label').textContent=done?'Результат примера':'На примере'
 const accent=document.createElement('em')
 accent.textContent=done?t.value:t.key
 $('h2').replaceChildren(done?t.end:t.head,accent)
 $('.copy p').textContent=done?t.info:t.about
 $('.action span').textContent=done?'Вернуться к примеру':i===2?'Попробовать на примере':t.start
 $('.measure span').textContent=t.from
 $('.measure strong').textContent=t.to
 art.setAttribute('aria-label',done?'Лисёнок улыбается':'Лисёнок '+t.pose)
 art.classList.toggle('tape',i===1)
 art.style.backgroundPosition=done?'0 100%':t.pos
 stopFoxMotion()
 if(!art.hidden && !reducedMotion.matches)
   art.animate([{opacity:.58,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:200,easing:'ease-out'})
}
const cards=tasks.map((t,i)=>{
 const card=document.createElement('article')
 card.style.setProperty('--tone',t.color)
 card.innerHTML='<button class="task"><span class="tile"><svg viewBox="0 0 24 24"><path d="'+t.icon+'"/></svg></span><b>'+t.name+'</b><small>'+t.sub+'</small></button><button class="star" aria-label="В избранное — '+t.name+'"><svg viewBox="0 0 24 24"><use href="#star"/></svg></button>'
 const [task,star]=card.children
 task.onclick=event=>{
   recent=[i,...recent.filter(j=>j!==i)]
   save('recent',recent)
   scene(i)
   const box=panel.getBoundingClientRect()
   if(event.detail && (box.top<0||box.bottom>innerHeight))
     panel.scrollIntoView({block:box.height<=innerHeight?'nearest':'start'})
 }
 star.onclick=()=>{
   fav=fav.includes(i)?fav.filter(j=>j!==i):[...fav,i]
   save('fav',fav)
   filter()
   if(card.hidden) (document.querySelector('article:not([hidden]) .star')||$('#empty button')).focus()
 }
 $('.tools').append(card)
 return card
})
function filter(){
 const words=input.value.toLowerCase().trim().split(/\s+/)
 const show=[]
 cards.forEach((card,i)=>{
   const t=tasks[i]
   const matches=[true,i!==2,i===2,recent.includes(i),fav.includes(i)][mode]
   const hay=[t.name,t.sub,t.terms,t.key].join(' ').toLowerCase()
   card.hidden=!matches||!words.every(w=>hay.includes(w))
   card.style.order=mode===3?recent.indexOf(i):0
   card.lastElementChild.setAttribute('aria-pressed',fav.includes(i))
   if(!card.hidden)show.push(i)
 })
 if(mode===3)show.sort((a,b)=>recent.indexOf(a)-recent.indexOf(b))
 cards.forEach((card,i)=>card.classList.toggle('wide',show.length%2===1&&show.at(-1)===i))
 modes.forEach((b,j)=>b.setAttribute('aria-pressed',j===mode))
 panel.hidden=!show.length
 $('#empty').hidden=!!show.length
 if(!show.length)$('#empty p').textContent=input.value?'Ничего не найдено. Попробуйте другое слово.':mode===4?'Нажмите звезду у инструмента, чтобы добавить его сюда.':'Здесь появятся недавно открытые инструменты.'
 else if(!show.includes(active)) scene(mode===3?recent.find(i=>show.includes(i)):show[0])
}
function category(i){mode=i;input.value='';filter()}
modes.forEach((b,i)=>b.onclick=()=>category(i===mode?0:i))
input.oninput=()=>{mode=0;filter()}
$('#empty button').onclick=()=>{category(0);input.focus()}
$('.action').onclick=()=>scene(active,!done)
const pdfTool=$('#pdfTool'),pdfFrame=$('#pdfFrame')
$('#own').onclick=e=>{
 if(active!==2||e.ctrlKey||e.metaKey||e.shiftKey)return
 e.preventDefault()
 if(!pdfFrame.hasAttribute('src'))pdfFrame.src=e.currentTarget.href
 pdfTool.showModal()
}
$('#leavePdf').onclick=()=>pdfTool.close()
pdfTool.onclose=()=>cards[2].firstElementChild.focus()
$('#theme').value=get('theme','light dark')
$('#fox').checked=get('fox',true)
function settings(){
 document.documentElement.style.colorScheme=$('#theme').value
 panel.classList.toggle('plain',!$('#fox').checked)
 art.hidden=!$('#fox').checked
}
prefs.onchange=()=>{settings();save('theme',$('#theme').value);save('fox',$('#fox').checked)}
document.addEventListener('click',e=>{if(!prefs.contains(e.target))prefs.open=false})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&prefs.open){prefs.open=false;$('summary').focus()}})
prefs.addEventListener('focusout',e=>{if(e.relatedTarget&&!prefs.contains(e.relatedTarget))prefs.open=false})
settings()
filter()
scene(0)
