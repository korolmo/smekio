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
    terms: "замазать номер машины скрыть адрес личные данные закрыть лицо",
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
    sub: "Страницы и диапазоны",
    terms: "пдф pdf разделение разбить извлечь вытащить вырезать отдельные страницу архив zip",
    color: "#9556bc",
    icon: "M9 3h6v10H9Zm3 10v3m-7 5v-5h14v5M3 21h4m10 0h4",
    head: "Извлечь ",
    key: "страницы 1–3, 5",
    about: "Из пятистраничного документа нужны только четыре страницы. Выберем номера и диапазоны.",
    start: "Разделить на примере",
    end: "Выбрано ",
    value: "4 страницы",
    info: "Выбранные страницы можно сохранить одним PDF или отдельными файлами в ZIP.",
    from: "5 страниц",
    to: "4 страницы",
    pose: "показывает документы",
    pos: "100% 0",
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
// Число уточняет задачу, но не обязано совпадать с лимитом в демонстрации.
function searchTerms(query: string) {
  const words = query.toLowerCase()
    .replace(/(^|\s)\d+\s*[×xх]\s*\d+(?=$|\s)/g, "$1px")
    .replace(/(^|\s)\d+(?:[.,]\d+)?\s*(кб|мб|kb|mb|px|пиксел(?:ей|я|ь|и))(?=$|[\s,!?])/g, "$1$2")
    .replace(/(^|\s)(?:jpe?g|png|webp)\s+в\s+(pdf|пдф)/g, "$1фото $2")
    .split(/[\s,!?]+/)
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

export function createWorkshop() {
  const root = document.createElement("div");
  root.className = "workshop";
  root.innerHTML = template;
  const $ = (s: string) => root.querySelector<HTMLElement>(s)!;
  ($("#logo") as HTMLImageElement).src = logo;
  const input = $("[type=search]") as HTMLInputElement,
    panel = $("section"),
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
    done = false;
  function stopFoxMotion() {
    for (const a of art.getAnimations()) a.cancel();
  }
  function scene(i: number, finished = false) {
    const own = $("#own") as HTMLAnchorElement;
    own.href = "#/" + names[i];
    own.textContent = "Открыть инструмент →";
    active = i;
    done = finished;
    const t = tasks[i];
    for (const [j, card] of cards.entries())
      card.querySelector(".example")!.setAttribute("aria-pressed", String(j === i));
    panel.classList.toggle("done", done);
    $("#label").textContent = done ? "Результат примера" : "На примере";
    const accent = document.createElement("em");
    accent.textContent = done ? t.value : t.key;
    $("h2").replaceChildren(done ? t.end : t.head, accent);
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
      $("h2").focus({ preventScroll: true });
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
    const terms = searchTerms(input.value);
    const show: number[] = [];
    cards.forEach((card, i) => {
      const t = tasks[i];
      const documentTool = t.id === "photo-pdf" || t.id === "scanner" || t.id === "pdf-merge" || t.id === "pdf-split";
      const matches = [true, !documentTool, documentTool, recent.includes(i), fav.includes(i)][mode];
      const hay = [t.name, t.sub, t.terms, t.key].join(" ").toLowerCase();
      card.hidden = !matches || !terms.every((w) => hay.includes(w));
      card.lastElementChild!.setAttribute("aria-pressed", String(fav.includes(i)));
      if (!card.hidden) show.push(i);
    });
    // Порядок обхода с клавиатуры должен совпадать с порядком карточек.
    const order = mode === 3 ? recent.map(i => cards[i]) : cards;
    if (order.some((card, i) => tools.children[i] !== card)) tools.prepend(...order);
    if (mode === 3) show.sort((a, b) => recent.indexOf(a) - recent.indexOf(b));
    modes.forEach((b, j) => b.setAttribute("aria-pressed", String(j === mode)));
    panel.hidden = !show.length;
    results.classList.toggle("visually-hidden", !!show.length);
    reset.hidden = !!show.length;
    if (!show.length) {
      status.textContent = input.value
        ? "Ничего не найдено. Попробуйте другое слово."
        : mode === 4
          ? "Нажмите звезду у инструмента, чтобы добавить его сюда."
          : "Здесь появятся недавно открытые инструменты.";
    } else {
      status.textContent = show.length === 1
        ? "Найден инструмент «" + tasks[show[0]].name + "»"
        : "Найдено инструментов — " + show.length;
      if (!show.includes(active)) scene(show[0]);
    }
  }
  modes.forEach((button, i) => {
    button.onclick = () => {
      mode = i === mode ? 0 : i;
      filter();
    };
  });
  input.oninput = filter;
  reset.onclick = () => {
    mode = 0;
    input.value = "";
    filter();
    input.focus();
  };
  $(".back-card").onclick = () => cards[active].querySelector<HTMLButtonElement>(".example")!.focus();
  $(".action").onclick = () => {
    scene(active, !done);
    status.textContent = $("h2").textContent + ". " + $(".copy p").textContent;
  };

  function apply() {
    document.documentElement.style.colorScheme = theme.value;
    panel.classList.toggle("plain", !fox.checked);
    art.hidden = !fox.checked;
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
