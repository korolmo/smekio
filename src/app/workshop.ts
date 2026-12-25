import { parseRequirements } from "../tools/requirements/conditions";
import template from "./workshop.html?raw";
import logo from "../logo.svg";
import { prefs } from "./preferences";
import { isTool, type Id } from "./registry";
import "./workshop.css";
const cardsById = {
  compress: {
    name: "Сжать фото",
    sub: "Вес в КБ или МБ",
    terms: "500 кб уменьшить размер вес лимит анкета анкеты сжатие",
    color: "#385ae0",
    icon: "M3 3l7 7H4m6 0V4m11 17-7-7h6m-6 0v6",
    head: "Сжать фото до ",
    key: "500 КБ",
    about: "Для анкеты нужен файл до 500 КБ. Уменьшим вес фотографии, сохранив её ширину и высоту.",
    start: "Сжать на примере",
    end: "Фото весит ",
    value: "487 КБ",
    info: "Фотография укладывается в лимит анкеты. Размер остался прежним — 2400 × 1600 пикселей.",
    from: "5,8 МБ",
    to: "487 КБ",
    pose: "показывает снимок маяка",
    pos: "0 0",
  },
  measure: {
    name: "Размеры на фото",
    sub: "Линии и подписи",
    terms: "измерить замер рулетка длина нанести подписать разметка",
    color: "#ec7922",
    icon: "M3 15 15 3l6 6L9 21Zm9-9 3 3m-6 0 2 2m-5 1 3 3",
    head: "Подписать длину ",
    key: "на фото",
    about:
      "Вы измерили парусник и знаете его длину. Покажем, где провести линию и подписать значение вручную.",
    start: "Отметить 6 м",
    end: "Длина парусника — ",
    value: "6 м",
    info: "На снимке появилась размерная линия. Значение ввёл человек по своему замеру.",
    from: "Парусник",
    to: "6 м",
    pose: "растягивает рулетку",
    pos: "center",
  },
  "photo-pdf": {
    name: "Фото в PDF",
    sub: "Один документ",
    terms: "пдф собрать три снимка документы файл конвертировать",
    color: "#ed5059",
    icon: "M6 3h8l5 5v13H6Zm8 0v6h5M9 13h7m-7 4h5",
    head: "Собрать фото в ",
    key: "один PDF",
    about:
      "Три фотографии нужно отправить одним файлом. Разместим каждую на своей странице в выбранном порядке.",
    start: "Собрать PDF",
    end: "Готов документ на ",
    value: "3 страницы",
    info: "Все снимки собраны в один PDF. Порядок фотографий сохранился.",
    from: "3 фото",
    to: "1 PDF",
    pose: "собирает три снимка со скрепкой",
    pos: "100% 0",
  },
  resize: {
    name: "Изменить размер и формат",
    sub: "Пиксели, JPG, PNG, WebP",
    terms: "фото ширина 1200 px высота уменьшить конвертировать",
    color: "#119b87",
    icon: "M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5m5-8h8v8H8Z",
    head: "Задать ширину ",
    key: "1200 пикселей",
    about:
      "Для сайта уменьшим ширину фотографии вдвое. Высоту подберём пропорционально, без обрезки краёв.",
    start: "Изменить ширину",
    end: "Новый размер — ",
    value: "1200 × 800",
    info: "Ширина и высота уменьшились вдвое. В кадре осталось всё, что было на снимке.",
    from: "2400 px",
    to: "1200 px",
    pose: "выглядывает из бирюзовой рамки",
    pos: "0 100%",
  },
  hide: {
    name: "Скрыть данные",
    sub: "Лица и номера",
    terms: "замазать номер машины скрыть адрес личные данные закрыть лицо паспортные реквизиты закрасить",
    color: "#884ce1",
    icon: "M2 12Q12 -1 22 12 12 25 2 12ZM4 21 20 3",
    head: "Скрыть номер ",
    key: "на фото",
    about:
      "Перед публикацией закроем номер на снимке непрозрачной полосой. Остальная часть фотографии сохранится.",
    start: "Закрыть номер",
    end: "Номер ",
    value: "скрыт",
    info: "На копии номер закрыт непрозрачной полосой. Исходная фотография осталась без изменений.",
    from: "А 042",
    to: "▰▰▰",
    pose: "держит щит с замком",
    pos: "100% 100%",
  },
  scanner: {
    name: "Сканер",
    sub: "Снять и выровнять лист",
    terms: "камера отсканировать документ скан пдф pdf перспектива границы",
    color: "#147a9e",
    icon: "M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M7 7h10v10H7ZM2 12h20",
    head: "Выровнять ",
    key: "документ",
    about: "Лист снят под углом. Проверим границы и сделаем текст контрастнее, сохранив цвет печати.",
    start: "Выровнять на примере",
    end: "Лист готов ",
    value: "для PDF",
    info: "Края выровнены. Теперь копию можно добавить в «Фото в PDF» и снять следующую страницу.",
    from: "Снимок",
    to: "Скан",
    pose: "показывает снимки",
    pos: "100% 0",
  },
  "pdf-merge": {
    name: "Объединить PDF",
    sub: "Несколько файлов в один",
    terms: "пдф pdf соединить объединение склеить готовые файлы",
    color: "#bc4e6d",
    icon: "M3 3h7v10H3Zm11 0h7v10h-7ZM5 16v2h14v-2m-7 2v3",
    head: "Объединить ",
    key: "два PDF",
    about: "Договор и приложение нужно отправить одним файлом. Зададим порядок документов.",
    start: "Объединить на примере",
    end: "Готов документ на ",
    value: "5 страниц",
    info: "Две страницы договора и три страницы приложения собраны в одном PDF.",
    from: "2 PDF",
    to: "1 PDF",
    pose: "собирает два документа",
    pos: "100% 0",
  },
  "pdf-split": {
    name: "Разделить PDF",
    sub: "Страницы, миниатюры и диапазоны",
    terms: "пдф pdf разделение разбить извлечь вытащить вырезать отдельные страницу архив zip переставить повернуть удалить миниатюры",
    color: "#9556bc",
    icon: "M9 3h6v10H9Zm3 10v3m-7 5v-5h14v5M3 21h4m10 0h4",
    head: "Извлечь ",
    key: "страницы 1–3, 5",
    about: "Из пятистраничного документа нужны только четыре страницы. Выберем номера и диапазоны.",
    start: "Разделить на примере",
    end: "Выбрано ",
    value: "4 страницы",
    info: "Выбирайте по номерам или миниатюрам, меняйте порядок и поворот. Сохраните один PDF либо ZIP при выборе диапазонов.",
    from: "5 страниц",
    to: "4 страницы",
    pose: "показывает документы",
    pos: "100% 0",
  },
  "pdf-compress": {
    name: "Сжать PDF",
    sub: "Уменьшить вес документа",
    terms: "pdf пдф сжатие сжать уменьшить размер вес лимит кб мб готовый документ",
    color: "#326da5",
    icon: "M6 3h8l5 5v13H6Zm8 0v6h5M9 10l3 3m-3 0h3v-3m4 8-3-3m3 0h-3v3",
    head: "Уменьшить ",
    key: "вес PDF",
    about: "Готовый документ содержит фотографии. Сожмём подходящие JPEG, сохранив страницы, текст и обычные ссылки.",
    start: "Сжать на примере",
    end: "PDF стал ",
    value: "меньше",
    info: "Уменьшенный PDF можно сравнить с исходным постранично. Размер результата зависит от содержимого и выбранного лимита.",
    from: "PDF с фото",
    to: "Меньший PDF",
    pose: "показывает документы",
    pos: "100% 0",
  },
  requirements: {
    name: "Фото по требованиям", sub: "Формат, пиксели и вес", terms: "требованиям",
    color: "#257b86", icon: "M3 4h18v16H3Zm4 8 3 3 7-7",
    head: "Подготовить фото ", key: "для анкеты",
    about: "Заданы формат JPG, ширина 800, высота 600 пикселей и лимит 300 КБ. Проверим свойства копии.",
    start: "Проверить на примере", end: "Фото укладывается ", value: "в требования",
    info: "Пример: JPG 800 × 600, 240 КБ. Все четыре условия выполнены.",
    from: "1200 × 1600", to: "800 × 600", pose: "показывает снимок", pos: "0 100%",
  },
  ocr: {
    name: "Распознать текст", sub: "Текст с фото и PDF",
    terms: "ocr распознавание извлечь прочитать текст фото скан документ pdf пдф копировать txt поиск поиском searchable",
    color: "#287c99", icon: "M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M7 8h10M7 12h10M7 16h6",
    head: "Распознать ", key: "печатный текст",
    about: "Из фото или PDF можно получить редактируемый текст на русском и английском языках.",
    start: "Показать пример", end: "Текст ", value: "готов",
    info: "Скачайте PDF с поиском или исправьте текст и сохраните его в TXT.",
    from: "Фото", to: "Текст", pose: "показывает документ", pos: "100% 0",
  },
  "remove-bg": {
    name: "Убрать фон", sub: "Прозрачный или белый",
    terms: "удалить удаление заменить замена вырезать объект фото фон фона без с сделать прозрачным прозрачность белом png товар маркетплейс remove background",
    color: "#128c7c", icon: "M4 13V6a2 2 0 0 1 2-2h6M4 17v1a2 2 0 0 0 2 2h2m4 0h2m4 0a2 2 0 0 0 2-2m0-4v-2m-4-9 1.5 3.5L21 8l-3.5 1.5L16 13l-1.5-3.5L11 8l3.5-1.5L16 3ZM7 16l3-4 3 4",
    head: "Убрать ", key: "фон с фото",
    about: "Отделите человека или товар от фона. Сохраните фото с прозрачностью или на белом фоне.",
    start: "Показать пример", end: "Фон ", value: "удалён",
    info: "Проверьте контуры объекта и скачайте PNG в исходном размере.",
    from: "Фото", to: "PNG", pose: "показывает снимок", pos: "0 100%",
  },
  products: {
    name: "Фото товаров", sub: "Карточки на белом фоне",
    terms: "товаров товар карточка карточки маркетплейсов маркетплейс озон wildberries wb каталог",
    color: "#b36a32", icon: "M3 3h18v18H3Zm5 13v-6l4-3 4 3v6ZM8 10l4 3 4-3",
    head: "Подготовить ", key: "фото товара",
    about: "Разместите товар по центру белого холста с выбранными полями.",
    start: "Показать пример", end: "Карточка ", value: "3:4",
    info: "Скачайте отдельные PNG или готовую серию в ZIP.",
    from: "Снимок", to: "Карточка", pose: "показывает снимок", pos: "0 100%",
  },
} satisfies Record<Id, {
  name: string;
  sub: string;
  terms: string;
  color: string;
  icon: string;
  head: string;
  key: string;
  about: string;
  start: string;
  end: string;
  value: string;
  info: string;
  from: string;
  to: string;
  pose: string;
  pos: string;
}>;

const names = Object.keys(cardsById).filter(isTool);
const tasks = names.map((id) => ({ id, ...cardsById[id] }));
const directions = [
  { title: "Фото", description: "От снимка до готовой картинки", quick: ["compress", "remove-bg"], more: ["requirements", "resize", "products", "hide", "measure"] },
  { title: "Документы", description: "От бумажного листа до PDF", quick: ["scanner", "photo-pdf"], more: ["pdf-merge", "pdf-split", "pdf-compress", "ocr"] },
] satisfies { title: string; description: string; quick: Id[]; more: Id[] }[];

const documentTools = new Set<Id>([...directions[1].quick, ...directions[1].more]);
// Число уточняет задачу, но не обязано совпадать с лимитом в демонстрации.
function searchLimit(query: string): number | undefined {
  const match = /^(?:(?:сжать|уменьшить|сжатие|вес|размер|лимит|фото|фотографи[юия]|до|не более)\s+)*(\d+(?:[.,]\d+)?)\s*(кб|мб|kb|mb)[.!?]?$/i.exec(query.trim());
  if (!match) return;
  const [whole, fraction = ""] = match[1].split(/[.,]/);
  const mb = /мб|mb/i.test(match[2]);
  const decimals = fraction.replace(/0+$/, "");
  if (decimals.length > (mb ? 3 : 0)) return;
  const kb = mb ? Number(whole) * 1000 + Number(decimals.padEnd(3, "0")) : Number(whole);
  if (Number.isInteger(kb) && kb >= 1 && kb <= 1_000_000) return kb;
}
function searchPdfLimit(query: string): number | undefined {
  if (!/(?:^|\s)(?:pdf|пдф)(?=\s|$)/i.test(query) || /фото/i.test(query)) return;
  return searchLimit(query.replace(/(?:^|\s)(?:pdf|пдф)(?=\s|$)/i, " ").trim().replace(/\s+/g, " "));
}

function searchTerms(query: string) {
  const words = query.toLowerCase()
    .replace(/(^|\s)\d+\s*[×xх]\s*\d+(?=$|\s)/g, "$1px")
    .replace(/(^|\s)\d+(?:[.,]\d+)?\s*(кб|мб|kb|mb|px|пиксел(?:ей|я|ь|и))(?=$|[\s,.!?])/g, "$1$2")
    .replace(/(^|\s)(?:jpe?g|png|webp)\s+в\s+(pdf|пдф)/g, "$1фото $2")
    .split(/[\s,.!?]+/)
    .filter(Boolean)
    .map(word => {
      if (word.startsWith("фотографи")) return "фото";
      if (word.startsWith("пиксел")) return "px";
      if (word === "jpeg") return "jpg";
      if (word === "перевести") return "конвертировать";
      return word === "kb" ? "кб" : word === "mb" ? "мб" : word;
    });
  const terms = words.filter(word => !["до", "для", "в", "на", "из"].includes(word))
    .map(word => word === "объединить" && words.includes("фото") ? "собрать" : word);
  return terms.length ? terms : words;
}

function noSearchResults(query: string) {
  if (/heic|heif/i.test(query)) return "HEIC пока не поддерживается. Для фото доступны JPG, PNG и WebP.";
  if (/(?:сжат|сжать|уменьшить|вес).*?(?:pdf|пдф)/i.test(query))
    return "Укажите одну задачу сжатия PDF и при необходимости один лимит в КБ или МБ.";
  if (/обрез|кадрир/i.test(query)) return "Для центральной обрезки откройте «Фото по требованиям» и укажите размеры. Обычное изменение размера работает с сохранением пропорций.";
  if (/\d+\s+на\s+\d+/.test(query)) return "Уточните единицы размера. Инструмент изменения размера работает в пикселях.";
  return "Такой запрос целиком пока недоступен. Уточните одну задачу или выберите инструмент и проверьте все условия вручную.";
}

export function createWorkshop() {
  const root = document.createElement("div");
  root.className = "workshop";
  root.innerHTML = template;
  const $ = (s: string) => root.querySelector<HTMLElement>(s)!;
  ($("#logo") as HTMLImageElement).src = logo;
  const input = $("[type=search]") as HTMLInputElement,
    panel = $(".example-panel"),
    tools = $(".tools"),
    results = $("#results"),
    status = $("#results p"),
    reset = $("#results button"),
    art = $(".fox"),
    settings = $("details") as HTMLDetailsElement;
  const fox = $("#fox") as HTMLInputElement,
    theme = $("#theme") as HTMLSelectElement;
  const modes = [
    ...root.querySelectorAll<HTMLButtonElement>(".categories button"),
    $("#recent"),
    $("#favorites"),
  ];
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let active = 0,
    mode = 0,
    done = false,
    catalogOpen = false;
  const home = $(".directions"), catalog = $(".catalog"), heading = $("h1"), demoHeading = $(".copy h2"),
    allTools = $(".all-tools"), toDirections = $(".to-directions"), categories = $(".categories");
  const directionArts: HTMLElement[] = [];
  function quickLink(id: Id) {
    const task = cardsById[id];
    const a = document.createElement("a");
    a.href = "#/" + id;
    a.className = "direction-action";
    a.style.setProperty("--tone", task.color);
    const name = id === "scanner" ? "Сканировать" : id === "photo-pdf" ? "Собрать PDF" : task.name;
    a.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${task.icon}"/></svg><span>${name}</span><span class="direction-arrow" aria-hidden="true">↗</span>`;
    return a;
  }
  for (const [i, direction] of directions.entries()) {
    const area = document.createElement("div");
    area.className = "direction";
    area.setAttribute("role", "region");
    area.setAttribute("aria-label", direction.title);
    const art = document.createElement("div");
    art.className = "direction-art";
    art.setAttribute("aria-hidden", "true");
    directionArts.push(art);
    const title = document.createElement("h2");
    title.textContent = direction.title;
    const description = document.createElement("p");
    description.textContent = direction.description;
    const expand = document.createElement("button");
    expand.className = "direction-expand";
    const label = `Ещё действия · ${direction.more.length}`;
    const more = document.createElement("div");
    more.id = `direction-more-${i}`;
    more.className = "direction-more";
    more.hidden = true;
    expand.setAttribute("aria-controls", more.id);
    expand.setAttribute("aria-expanded", "false");
    expand.setAttribute("aria-label", label);
    expand.textContent = label;
    expand.onclick = () => {
      more.hidden = !more.hidden;
      expand.setAttribute("aria-expanded", String(!more.hidden));
      expand.textContent = more.hidden ? label : "Свернуть";
      expand.setAttribute("aria-label", expand.textContent);
    };
    more.append(...direction.more.map(quickLink));
    area.append(art, title, description, ...direction.quick.map(quickLink), expand, more);
    $(".direction-pair").append(area);
  }
  function showView() {
    const showCatalog = catalogOpen || mode !== 0 || !!input.value;
    home.hidden = showCatalog;
    catalog.hidden = !showCatalog;
    categories.hidden = !showCatalog;
    toDirections.hidden = !showCatalog;
    heading.textContent = showCatalog ? "Все инструменты" : "Что хотите сделать?";
    root.classList.toggle("home", !showCatalog);
    if (root.isConnected) document.title = "Смекио · " + heading.textContent;
  }
  function setSearchLink(link: HTMLAnchorElement, id: Id) {
    if (id === "requirements" && parseRequirements(input.value)) link.dataset.requirements = input.value;
    else delete link.dataset.requirements;
    const kb = id === "compress" ? searchLimit(input.value) : id === "pdf-compress" ? searchPdfLimit(input.value) : undefined;
    if (kb === undefined) delete link.dataset.searchLimit;
    else link.dataset.searchLimit = String(kb);
    return kb;
  }
  function stopFoxMotion() {
    for (const a of art.getAnimations()) a.cancel();
  }
  function scene(i: number, finished = false) {
    const own = $("#own") as HTMLAnchorElement;
    own.href = "#/" + names[i];
    const kb = setSearchLink(own, names[i]);
    own.textContent = kb === undefined ? "Открыть инструмент →" : `Открыть с лимитом ${kb} КБ →`;
    active = i;
    done = finished;
    const t = tasks[i];
    for (const [j, card] of cards.entries())
      card.querySelector(".example")!.setAttribute("aria-pressed", String(j === i));
    panel.classList.toggle("done", done);
    $("#label").textContent = done ? "Результат примера" : "На примере";
    const accent = document.createElement("em");
    accent.textContent = done ? t.value : t.key;
    demoHeading.replaceChildren(done ? t.end : t.head, accent);
    $(".copy p").textContent = done ? t.info : t.about;
    $(".action span").textContent = done
      ? "Вернуться к примеру"
      : i === 2
        ? "Попробовать на примере"
        : t.start;
    $(".measure span").textContent = t.from;
    $(".measure strong").textContent = t.to;
    art.setAttribute("aria-label", done ? "Лисёнок улыбается" : "Лисёнок " + t.pose);
    art.classList.toggle("tape", i === 1);
    art.style.backgroundPosition = done ? "0 100%" : t.pos;
    stopFoxMotion();
    if (!art.hidden && !reducedMotion.matches)
      art.animate(
        [
          { opacity: 0.58, translate: "0 5px" },
          { opacity: 1, translate: "0 0" },
        ],
        { duration: 200, easing: "ease-out" },
      );
  }

  const cards = tasks.map((t, i) => {
    const id = t.id,
      card = document.createElement("article");
    const title = document.createElement("a");
    title.href = "#/" + id;
    title.setAttribute("aria-label", t.name);
    card.setAttribute("aria-label", t.name);
    title.className = "task";
    card.style.setProperty("--tone", t.color);
    title.innerHTML =
      '<span class="tile"><svg viewBox="0 0 24 24"><path d="' +
      t.icon +
      '"/></svg></span><b>' +
      t.name +
      "</b><small>" +
      t.sub +
      "</small>";
    const demo = document.createElement("button"),
      star = document.createElement("button");
    demo.title = "Пример — " + t.name;
    demo.setAttribute("aria-label", demo.title);
    demo.innerHTML =
      '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M10 8l6 4-6 4Z"/></svg><span>Пример</span>';
    demo.className = "example";
    demo.onclick = () => {
      status.textContent = "";
      scene(i);
      demoHeading.focus({ preventScroll: true });
      panel.scrollIntoView({ block: "nearest" });
    };
    star.className = "star";
    star.setAttribute("aria-label", "В избранное — " + t.name);
    star.innerHTML = '<svg viewBox="0 0 24 24"><use href="#star"/></svg>';
    star.onclick = () => {
      const f = prefs.value.favorites;
      prefs.update({ favorites: f.includes(id) ? f.filter((v) => v !== id) : [...f, id] });
      filter();
      if (card.hidden) ($("article:not([hidden]) .star") || reset).focus();
    };
    card.append(title, demo, star);
    tools.append(card);
    return card;
  });
  function filter() {
    const recent = prefs.value.recent.map((id) => names.indexOf(id)),
      fav = prefs.value.favorites.map((id) => names.indexOf(id));
    const pdfKb = searchPdfLimit(input.value);
    const kb = pdfKb ?? searchLimit(input.value);
    const weightTool = pdfKb !== undefined ? "pdf-compress" : kb !== undefined ? "compress" : undefined;
    const requirements = parseRequirements(input.value);
    const terms = kb === undefined ? searchTerms(input.value) : ["кб"];
    const weightWithoutLimit = /\d\s*(?:кб|мб|kb|mb)(?![\p{L}])/iu.test(input.value) && kb === undefined;
    const show: number[] = [];
    cards.forEach((card, i) => {
      const t = tasks[i];
      const documentTool = documentTools.has(t.id);
      const matches = [true, !documentTool, documentTool, recent.includes(i), fav.includes(i)][mode];
      const hay = [t.name, t.sub, t.terms, t.key].join(" ").toLowerCase();
      const unrelatedOcr = t.id === "ocr" && terms.length > 1 && !terms.some(w => /^(?:ocr|распозн|текст|прочит|извлеч|копир|поиск|searchable|txt)/.test(w));
      card.hidden = !matches || (requirements ? t.id !== "requirements" : weightTool ? t.id !== weightTool : weightWithoutLimit || unrelatedOcr || !terms.every((w) => hay.includes(w)) || (t.id === "requirements" && terms.length > 0 && !terms.some(w => w.startsWith("требован"))));
      const link = card.querySelector<HTMLAnchorElement>("a")!;
      const kb = setSearchLink(link, t.id);
      link.querySelector("small")!.textContent = kb === undefined ? t.sub : `До ${kb} КБ · новый сеанс`;
      if (kb === undefined) link.removeAttribute("aria-description");
      else link.setAttribute("aria-description", `До ${kb} КБ для нового сеанса`);
      card.lastElementChild!.setAttribute("aria-pressed", String(fav.includes(i)));
      if (!card.hidden) show.push(i);
    });
    // Порядок обхода с клавиатуры должен совпадать с порядком карточек.
    const order = mode === 3 ? recent.map(i => cards[i]) : cards;
    if (order.some((card, i) => tools.children[i] !== card)) tools.prepend(...order);
    if (mode === 3) show.sort((a, b) => recent.indexOf(a) - recent.indexOf(b));
    modes.forEach((b, j) => b.setAttribute("aria-pressed", String(j === mode)));
    showView();
    panel.hidden = !show.length;
    results.classList.toggle("visually-hidden", !!show.length);
    reset.hidden = !!show.length;
    if (!show.length) {
      status.textContent = input.value
        ? "Ничего не найдено. " + noSearchResults(input.value)
        : mode === 4
          ? "Нажмите звезду у инструмента, чтобы добавить его сюда."
          : "Здесь появятся недавно открытые инструменты.";
    } else {
      status.textContent = show.length === 1
        ? "Найден инструмент «" + tasks[show[0]].name + "»"
        : "Найдено инструментов — " + show.length;
      if (!show.includes(active)) scene(show[0]);
      else if (names[active] === "compress" || names[active] === "pdf-compress" || names[active] === "requirements") {
        const own = $("#own") as HTMLAnchorElement;
        const kb = setSearchLink(own, names[active]);
        own.textContent = kb === undefined ? "Открыть инструмент →" : `Открыть с лимитом ${kb} КБ →`;
      }
    }
  }
  modes.forEach((button, i) => {
    button.onclick = () => {
      mode = i === mode ? 0 : i;
      if (i < 3) catalogOpen = true;
      filter();
    };
  });
  allTools.onclick = () => {
    catalogOpen = true;
    filter();
    heading.focus();
    window.scrollTo(0, 0);
  };
  toDirections.onclick = () => {
    catalogOpen = false;
    mode = 0;
    input.value = "";
    filter();
    heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  input.oninput = filter;
  reset.onclick = () => {
    catalogOpen = true;
    mode = 0;
    input.value = "";
    filter();
    input.focus();
  };
  $(".back-card").onclick = () => cards[active].querySelector<HTMLButtonElement>(".example")!.focus();
  $(".action").onclick = () => {
    scene(active, !done);
    status.textContent = demoHeading.textContent + ". " + $(".copy p").textContent;
  };

  function apply() {
    document.documentElement.style.colorScheme = theme.value;
    panel.classList.toggle("plain", !fox.checked);
    art.hidden = !fox.checked;
    for (const directionArt of directionArts) directionArt.hidden = !fox.checked;
  }
  settings.onchange = () => {
    prefs.update({ theme: theme.value as typeof prefs.value.theme, fox: fox.checked });
    apply();
  };
  settings.addEventListener("focusout", (e) => {
    if (e.relatedTarget instanceof Node && !settings.contains(e.relatedTarget))
      settings.open = false;
  });
  root.onkeydown = (e) => {
    if (e.key === "Escape" && settings.open) {
      settings.open = false;
      $("summary").focus();
    }
  };
  root.onclick = (e) => {
    if (!settings.contains(e.target as Node)) settings.open = false;
  };
  function motion() {
    if (reducedMotion.matches) stopFoxMotion();
  }
  function suspend() {
    stopFoxMotion();
    reducedMotion.removeEventListener("change", motion);
    settings.open = false;
    root.remove();
  }
  return {
    activate(host: HTMLElement) {
      theme.value = prefs.value.theme;
      fox.checked = prefs.value.fox;
      apply();
      host.replaceChildren(root);
      filter();
      scene(active, done);
      reducedMotion.addEventListener("change", motion);
    },
    suspend,
    dispose: suspend,
  };
}
