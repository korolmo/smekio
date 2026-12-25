import type { Screen } from "../../app/registry";
import { matchingPreview } from "../../app/photo-task";
import { bindInputs } from "../../app/inputs";
import { run } from "../../app/jobs";
import { prefs } from "../../app/preferences";
import { forgetPhoto } from "../../app/shell";
import { validRequirements, type Requirements } from "./conditions";
import { inspect, inspectSource, matches, prepare, type Facts } from "./photo";
import { createFraming } from "./framing";
import { initialFrame, type FrameMode } from "./frame";
import { bindRequirementsOptions } from "./options";
import template from "./view.html?raw";
import "./style.css";

export function createRequirements(): Screen {
  const root = document.createElement("div");
  root.innerHTML = template;
  const get = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>("#" + id)!;
  const field = (id: string) => get<HTMLInputElement>(id);
  const file = field("file"), preview = get<HTMLImageElement>("preview"), save = get<HTMLAnchorElement>("save");
  let source: { file: File; facts: Facts } | undefined;
  let result: { blob: Blob; facts: Facts } | undefined;
  let job: AbortController | undefined, life: AbortController | undefined, url = "";
  let error = "", replacementError = "";
  const chosen = new Set<keyof Requirements>();
  const accept = field("accept");
  const mode = () => root.querySelector<HTMLInputElement>("[name=frame]:checked")!.value as FrameMode;
  const framing = createFraming(root, change);
  const choose = get<HTMLButtonElement>("choose");
  const target = (): Requirements => ({ kind: get<HTMLSelectElement>("format").value, w: Number(field("width").value), h: Number(field("height").value), kb: Number(field("limit").value) });
  const formatName = (kind: string) => kind === "jpeg" ? "JPG" : kind === "webp" ? "WebP" : "PNG";
  const sourceRequirements = (facts: Facts): Requirements => ({ kind: facts.kind, w: facts.w, h: facts.h,
    kb: Math.max(1, Math.min(1_000_000, Math.ceil(facts.bytes / 1000))) });
  function showPlan(requirements: Requirements) {
    const facts = source?.facts;
    get("plan-source-format").textContent = facts ? formatName(facts.kind) : "—";
    get("plan-source-size").textContent = facts ? `${facts.w} × ${facts.h} px` : "—";
    get("plan-source-bytes").textContent = facts ? `${facts.bytes} байт` : "—";
    get("plan-target-format").textContent = facts || chosen.has("kind") ? formatName(requirements.kind) : "Как в исходнике";
    const width = facts || chosen.has("w") ? requirements.w || "—" : "авто";
    const height = facts || chosen.has("h") ? requirements.h || "—" : "авто";
    get("plan-target-size").textContent = facts || chosen.has("w") || chosen.has("h") ? `${width} × ${height} px` : "Как в исходнике";
    get("plan-target-limit").textContent = facts || chosen.has("kb") ? `до ${requirements.kb || "—"} КБ` : "Как в исходнике";
    const frame = mode();
    const framingNames = { crop: "Центральная обрезка", manual: "Ручное кадрирование", fields: "Белые поля", blur: "Размытые поля" };
    get("plan-frame").hidden = !facts || frame === "crop" && facts.w * requirements.h === facts.h * requirements.w;
    get("plan-frame").textContent = `Кадр: ${framingNames[frame]}.`;
  }
  function conflict() {
    const requirements = target();
    if (!source || !result || job || replacementError || !validRequirements(requirements)) return;
    const excess = result.facts.bytes - requirements.kb * 1000;
    if (excess <= 0) return;
    return { requirements, excess, w: Math.max(1, Math.round(requirements.w / 2)),
      h: Math.max(1, Math.round(requirements.h / 2)), kb: Math.ceil(result.facts.bytes / 1000),
      kind: requirements.kind !== "webp" ? "webp" : source.facts.alpha ? undefined : "jpeg" };
  }
  function showConflict() {
    const advice = conflict();
    get("conflict").hidden = !advice;
    if (!advice) return;
    get("excess").textContent = `Превышение на ${advice.excess} байт. Копия весит ${result!.facts.bytes} байт.`;
    get("smaller").hidden = advice.requirements.w === advice.w && advice.requirements.h === advice.h;
    get("smaller").textContent = `Уменьшить до ${advice.w} × ${advice.h} px`;
    get("other-format").hidden = !advice.kind;
    get("other-format").textContent = advice.kind ? `Сменить формат на ${formatName(advice.kind)}` : "";
    get("higher-limit").hidden = advice.kb > 1_000_000;
    get("higher-limit").textContent = `Повысить лимит до ${advice.kb} КБ`;
  }
  function release() {
    preview.removeAttribute("src");
    save.removeAttribute("href");
    if (url) URL.revokeObjectURL(url);
    url = "";
  }
  function update() {
    const requirements = target(), valid = validRequirements(requirements);
    const blocked = !!replacementError && !!source;
    const matte = !!source?.facts.alpha && requirements.kind === "jpeg";
    framing.show(source, valid ? requirements : undefined, mode(), !!job || blocked, !!life, !!result);
    const facts = result?.facts ?? source?.facts;
    const checked = facts && valid ? matches(facts, requirements) : undefined;
    const ready = !job && !replacementError && (!matte || accept.checked) && !!result && !!checked?.every(Boolean);
    get<HTMLFieldSetElement>("options").disabled = !!job || blocked;
    get<HTMLFieldSetElement>("extra").disabled = !!job || blocked;
    get<HTMLButtonElement>("as-source").disabled = !source || !!job || blocked;
    accept.disabled = !!job || blocked;
    choose.textContent = source ? "Заменить фото" : "Выбрать фото";
    choose.classList.toggle("primary", !source);
    get("matte").hidden = !matte;
    get<HTMLButtonElement>("apply").disabled = !source || !valid || !!job || blocked || matte && !accept.checked;
    get("cancel").hidden = !job;
    get("name").textContent = source ? (blocked ? "Предыдущее фото: " : "") + source.file.name : "";
    get("replacement-error").hidden = !replacementError;
    get("replacement-error").textContent = replacementError ? "Новое фото не загружено. " + replacementError + (source ? " Предыдущая работа сохранена." : "") : "";
    get("restore").hidden = !blocked || !!job;
    get("name").hidden = !source;
    get("remove").hidden = !source || !!job;
    get("empty").hidden = !!source || !!job;
    get("requirements-fox").hidden = !prefs.value.fox;
    get("error").hidden = !error;
    get("error").textContent = error;
    get("status").textContent = job ? "Обрабатываем фото…" : replacementError ? "Новое фото не загружено" : !valid ? "Проверьте требования: до 16 Мп, 8192 px и целый лимит от 1 КБ" : matte && !accept.checked ? "Подтвердите белый фон JPG" : ready ? "Все условия выполнены" : result ? "Копия не соответствует всем условиям" : source ? "Проверяем исходное фото" : "Выберите фото";
    showPlan(requirements);
    showConflict();
    get("caption").hidden = !facts;
    get("caption").textContent = blocked ? (result ? "Предыдущая копия" : "Предыдущее фото") : result ? (result.blob === source?.file ? "Исходник подходит без перекодирования" : "Готовый кадр") : "Исходное фото";
    const list = get("checks");
    list.replaceChildren();
    if (facts && checked) {
      const details = [
        `Формат: ${formatName(facts.kind)} · требуется ${formatName(requirements.kind)}`,
        `Ширина: ${facts.w} px · требуется ${requirements.w} px`,
        `Высота: ${facts.h} px · требуется ${requirements.h} px`,
        `Размер файла: ${facts.bytes} байт · до ${requirements.kb * 1000} байт`,
      ];
      details.forEach((detail, i) => {
        const li = document.createElement("li");
        li.textContent = `${checked[i] ? "Выполнено" : "Не выполнено"} — ${detail}`;
        list.append(li);
      });
    }
    release();
    const blob = result?.blob;
    preview.hidden = !blob;
    save.hidden = !ready;
    if (blob && life) {
      url = URL.createObjectURL(blob);
      preview.src = url;
      if (ready) {
        save.href = url;
        save.download = result!.blob === source?.file ? source!.file.name : `${source!.file.name.replace(/\.[^.]+$/, "")}-готово.${requirements.kind === "jpeg" ? "jpg" : requirements.kind}`;
      }
    }
  }
  function cancel() {
    job?.abort();
    job = undefined;
  }
  async function work(operation: (signal: AbortSignal) => Promise<void>, onError = (message: string) => { error = message; }) {
    cancel();
    const controller = job = new AbortController();
    error = "";
    update();
    try { await run(operation, controller.signal); }
    catch (e) { if (!controller.signal.aborted) onError((e as Error).message); }
    finally { if (job === controller) { job = undefined; update(); } }
  }
  function receive(files: File[]) {
    replacementError = "";
    if (files.length !== 1) { cancel(); replacementError = "Выберите один снимок."; update(); return; }
    void work(async signal => {
      const facts = await inspectSource(files[0], signal);
      signal.throwIfAborted();
      if (source && source.file !== files[0]) forgetPhoto(source.file);
      source = { file: files[0], facts };
      result = undefined;
      accept.checked = false;
      const previous = target();
      setRequirements({
        kind: chosen.has("kind") ? previous.kind : facts.kind,
        w: chosen.has("w") ? previous.w : chosen.has("h") ? Math.max(1, Math.round(previous.h * facts.w / facts.h)) : facts.w,
        h: chosen.has("h") ? previous.h : chosen.has("w") ? Math.max(1, Math.round(previous.w * facts.h / facts.w)) : facts.h,
        kb: chosen.has("kb") ? previous.kb : sourceRequirements(facts).kb,
      });
    }, message => { replacementError = message; });
  }
  get("restore").onclick = () => { replacementError = ""; error = ""; update(); choose.focus(); };
  choose.onclick = () => file.click();
  file.onchange = () => {
    const files = Array.from(file.files ?? []);
    file.value = "";
    if (files.length) { receive(files); if (life) choose.focus({ preventScroll: true }); }
  };
  function change() { result = undefined; error = ""; update(); }
  get("options").oninput = event => {
    if (event.target === get("format")) { chosen.add("kind"); accept.checked = false; }
    if (event.target === field("limit")) chosen.add("kb");
    if (event.target === field("width")) {
      chosen.add("w");
      if (source && !chosen.has("h") && field("width").valueAsNumber > 0)
        field("height").value = String(Math.max(1, Math.round(field("width").valueAsNumber * source.facts.h / source.facts.w)));
    }
    if (event.target === field("height")) {
      chosen.add("h");
      if (source && !chosen.has("w") && field("height").valueAsNumber > 0)
        field("width").value = String(Math.max(1, Math.round(field("height").valueAsNumber * source.facts.w / source.facts.h)));
    }
    change();
  };
  accept.oninput = change;
  function setRequirements(value: Requirements) {
    if (target().kind !== value.kind) accept.checked = false;
    get<HTMLSelectElement>("format").value = value.kind;
    field("width").value = String(value.w);
    field("height").value = String(value.h);
    field("limit").value = String(value.kb);
  }
  function chooseAll() { for (const key of ["kind", "w", "h", "kb"] as const) chosen.add(key); }
  function applyRequirements(value: Requirements) { chooseAll(); setRequirements(value); change(); }
  function showConditionsText(value: Requirements) {
    get<HTMLTextAreaElement>("requirements-text").value = `${formatName(value.kind)} ${value.w}×${value.h} до ${value.kb} КБ`;
    get("parse-status").hidden = true;
  }
  function applySuggestedRequirements(value: Requirements) {
    if (!validRequirements(value)) return;
    applyRequirements(value);
    showConditionsText(value);
  }
  get("as-source").onclick = () => {
    if (!source) return;
    chosen.clear();
    const requirements = sourceRequirements(source.facts);
    setRequirements(requirements);
    root.querySelector<HTMLInputElement>("[name=frame][value=crop]")!.checked = true;
    framing.restore(initialFrame());
    showConditionsText(requirements);
    change();
  };
  const presets: Record<string, Requirements> = {
    form: { kind: "jpeg", w: 800, h: 600, kb: 300 },
    square: { kind: "webp", w: 1000, h: 1000, kb: 250 },
    portrait: { kind: "jpeg", w: 600, h: 800, kb: 300 },
  };
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-preset]")) {
    button.onclick = () => applySuggestedRequirements(presets[button.dataset.preset!]);
  }
  function applyCorrection(value: Requirements) {
    applySuggestedRequirements(value);
    get("apply").focus();
    if (get("matte").hidden === false && !accept.checked) accept.focus();
  }
  get("smaller").onclick = () => {
    const advice = conflict();
    if (advice) applyCorrection({ ...advice.requirements, w: advice.w, h: advice.h });
  };
  get("other-format").onclick = () => {
    const advice = conflict();
    if (advice?.kind) applyCorrection({ ...advice.requirements, kind: advice.kind });
  };
  get("higher-limit").onclick = () => {
    const advice = conflict();
    if (advice) applyCorrection({ ...advice.requirements, kb: advice.kb });
  };
  bindRequirementsOptions(root, target, applyRequirements);
  function presentResult() {
    if (!root.isConnected || job) return;
    const focus = !save.hidden ? save : !get("conflict").hidden ? get("conflict-title") : error ? get("error") : get("status");
    focus.focus();
  }
  get("apply").onclick = () => {
    const input = source, requirements = target();
    if (!input || !validRequirements(requirements) || input.facts.alpha && requirements.kind === "jpeg" && !accept.checked) return;
    chooseAll();
    if (result && matches(result.facts, requirements).every(Boolean)) { presentResult(); return; }
    const frame = framing.value();
    let completed = false;
    void work(async signal => {
      const blob = await prepare(input.file, input.facts, requirements, frame, signal);
      const facts = await inspect(blob);
      signal.throwIfAborted();
      result = { blob, facts };
      completed = true;
    }, message => { error = message; completed = true; }).then(() => {
      if (completed && source === input) presentResult();
    });
  };
  get("cancel").onclick = () => { cancel(); error = "Обработка отменена. Можно повторить."; update(); get("apply").focus(); };
  function removePhoto() {
    cancel();
    source = result = undefined;
    accept.checked = false;
    replacementError = error = "";
    chosen.clear();
    update();
  }
  get("remove").onclick = () => {
    if (source) forgetPhoto(source.file);
    removePhoto();
    choose.focus();
  };
  return {
    photoTask: {
      discard: removePhoto,
      current() {
        if (!source) return;
        const conditions = target();
        const valid = validRequirements(conditions);
        const matte = source.facts.alpha && conditions.kind === "jpeg" ? "#ffffff" : undefined;
        return { file: source.file, ...(valid ? conditions : { ...source.facts, kb: undefined }), frame: valid ? framing.value() : undefined,
          matte, matteConfirmed: !!matte && accept.checked,
          preview: valid && result && !replacementError && matches(result.facts, conditions).every(Boolean)
            ? { blob: result.blob, ...result.facts, matte } : undefined };
      },
      async adopt(draft) {
        await work(async signal => {
          const next = source?.file === draft.file ? source : { file: draft.file, facts: await inspectSource(draft.file, signal) };
          const requirements = { kind: draft.kind, w: draft.w, h: draft.h, kb: draft.kb ?? target().kb };
          const frame = draft.frame ?? initialFrame();
          const matte = !!next.facts.alpha && requirements.kind === "jpeg";
          const accepted = matte && draft.matte === "#ffffff" && !!draft.matteConfirmed;
          const preview = matchingPreview(draft, requirements.w, requirements.h, requirements.kind, requirements.kb * 1000);
          let checked: typeof result;
          if (preview && (!matte || accepted && preview.matte === "#ffffff")) {
            const facts = await inspect(preview.blob);
            if (matches(facts, requirements).every(Boolean)) checked = { blob: preview.blob, facts };
          }
          signal.throwIfAborted();
          source = next;
          result = checked;
          replacementError = "";
          chooseAll();
          setRequirements(requirements);
          accept.checked = accepted;
          root.querySelector<HTMLInputElement>(`[name=frame][value=${frame.mode}]`)!.checked = true;
          framing.show(source, requirements, frame.mode, true, !!life, !!result);
          framing.restore(frame);
        }, message => { replacementError = message; });
      },
    },
    setSearchRequirements: applyRequirements,
    activate(host) { host.replaceChildren(root); life = new AbortController(); bindInputs(root, receive, life.signal); update(); },
    suspend() { cancel(); life?.abort(); life = undefined; release(); framing.release(); },
    dispose() { cancel(); life?.abort(); life = undefined; release(); source = result = undefined; root.remove(); },
  };
}
