import { parseRequirements, validRequirements, type Requirements } from "./conditions";
const categories = { own: "Собственные настройки", forms: "Анкеты", market: "Маркетплейсы" } as const;
type Category = keyof typeof categories;
type Template = { name: string; category: Category; value: Requirements; custom: boolean };

export function bindRequirementsOptions(root: HTMLElement, current: () => Requirements, apply: (requirements: Requirements) => void) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>("#" + id)!;
  const select = get<HTMLSelectElement>("template"), name = get<HTMLInputElement>("template-name");
  const category = get<HTMLSelectElement>("category"), text = get<HTMLTextAreaElement>("requirements-text");
  const use = get<HTMLButtonElement>("use-template"), remove = get<HTMLButtonElement>("delete-template");
  const templates = new Map<string, Template>([["example", { name: "Пример анкеты (условные требования)", category: "forms", value: { kind: "jpeg", w: 800, h: 600, kb: 300 }, custom: false }]]);
  let sequence = 0;
  function message(id: string, value: string) {
    const element = get(id);
    element.textContent = value;
    element.hidden = !value;
  }
  function buttons() {
    const selected = templates.get(select.value);
    use.disabled = !selected;
    remove.disabled = !selected?.custom;
  }
  function list(selected = "") {
    select.replaceChildren(new Option("Выберите шаблон", ""));
    for (const [id, label] of Object.entries(categories)) {
      const group = document.createElement("optgroup");
      group.label = label;
      for (const [key, template] of templates) {
        if (template.category === id) group.append(new Option(template.name, key));
      }
      if (group.childElementCount) select.append(group);
    }
    select.value = selected;
    buttons();
  }
  select.onchange = () => { buttons(); message("template-status", ""); };
  text.oninput = () => message("parse-status", "");
  text.onkeydown = event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      get<HTMLButtonElement>("parse").click();
    }
  };
  get("parse").onclick = () => {
    const value = parseRequirements(text.value);
    if (!value) {
      message("parse-status", "Не удалось однозначно разобрать все условия. Укажите один формат, точные размеры в пикселях и максимальный вес. Действующие поля сохранены.");
      return;
    }
    apply(value);
    message("parse-status", "Условия применены. Проверьте план.");
  };
  use.onclick = () => {
    const selected = templates.get(select.value);
    if (!selected) return;
    apply(selected.value);
    message("template-status", "Шаблон применён.");
  };
  remove.onclick = () => {
    if (!templates.get(select.value)?.custom) return;
    templates.delete(select.value);
    list();
    message("template-status", "Шаблон удалён.");
    select.focus();
  };
  get("add-template").onclick = () => {
    const title = name.value.trim(), value = current(), group = category.value as Category;
    if (!title || !validRequirements(value)) {
      message("template-status", "Укажите название и проверьте действующие требования.");
      return;
    }
    if ([...templates.values()].some(t => t.category === group && t.name.toLowerCase() === title.toLowerCase())) {
      message("template-status", "В этой категории уже есть шаблон с таким названием.");
      return;
    }
    const id = String(++sequence);
    templates.set(id, { name: title, category: group, value: { ...value }, custom: true });
    list(id);
    name.value = "";
    message("template-status", "Шаблон сохранён в этой вкладке.");
  };
  list();
}
