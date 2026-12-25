import { bindInputs } from "../../app/inputs";
import { run } from "../../app/jobs";
import { prefs } from "../../app/preferences";
import type { Screen } from "../../app/registry";
import { original } from "../../app/session";
import { send } from "../../app/shell";
import { encode } from "../../media/raster";
import { frame, type Quad } from "./geometry";
import { handles } from "./handles";
import { openFrame, release, shoot } from "./input";
import { enhance, rectify } from "./raster";
import template from "./view.html?raw";
import "../../app/media.css";
import "../../app/photo-workflow.css";
import "./style.css";

type Draft = { file: File; points: Quad; hint: string; alpha: boolean; preview: boolean; improved: boolean };

export function createScanner(): Screen {
  const root = document.createElement("div");
  root.className = "scanner-tool";
  root.innerHTML = '<div class="wrap">' + template + "</div>";
  const get = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const file = get<HTMLInputElement>("#file"), result = get<HTMLCanvasElement>("#result");
  let source = get<HTMLCanvasElement>("#surface canvas");
  let life = new AbortController(), job: AbortController | undefined;
  let restoring: AbortSignal | undefined;
  let draft: Draft | undefined, pixels: ImageData | undefined;
  const hint = get("#hint"), error = get("#error"), actions = get(".actions");
  const showCorners = handles(get("#surface"), () => {
    if (draft) draft.hint = hint.textContent = "Границы изменены вручную.";
  });

  function refresh() {
    const preview = !!pixels;
    const ready = !!draft && source.width > 0;
    get(".fox").hidden = !prefs.value.fox || !!job || !error.hidden;
    get("#restore").hidden = !draft || ready || !!job;
    get("#drop").hidden = get("#guide").hidden = !!draft;
    const controls = get(draft ? "#replacement" : "#drop");
    if (actions.parentElement !== controls) controls.append(actions);
    get("#camera").className = draft ? "soft" : "main";
    get("#bounds").hidden = get("#adjust").hidden = !ready || preview;
    result.hidden = get("#compare").hidden = !preview;
    get("#remove").hidden = !draft;
    get("#alpha").hidden = !draft?.alpha;
    get("#choose").textContent = draft ? "Другое фото" : "Выбрать фото";
    get("#busy").hidden = get("#stop").hidden = !job;
    for (const el of root.querySelectorAll<HTMLElement>(".actions, .settings, #bounds"))
      el.inert = !!job;
    if (draft && ready && !preview) {
      hint.textContent = draft.hint;
      showCorners(draft.points, source.width, source.height);
    }
  }

  function cancel() {
    job?.abort();
    job = undefined;
    refresh();
  }

  async function perform(message: string, work: (signal: AbortSignal) => Promise<void>, focus?: string, cancelFocus?: string) {
    if (job) return;
    const task = new AbortController();
    job = task;
    error.hidden = true;
    get("#busy").textContent = message;
    refresh();
    try {
      await work(task.signal);
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        focus = cancelFocus;
      } else if (!task.signal.aborted) {
        error.textContent = (e as Error).message;
        error.hidden = false;
      }
    } finally {
      if (restoring === task.signal) restoring = undefined;
      if (job === task) {
        job = undefined;
        refresh();
        if (!error.hidden && !draft) get("#choose").focus();
        else if (focus && error.hidden) get(focus).focus();
      }
    }
  }

  function clearPreview() {
    pixels = undefined;
    release(result);
  }

  function compare(improved: boolean) {
    if (!pixels || !draft) return;
    const ctx = result.getContext("2d")!;
    if (improved) {
      const copy = new ImageData(pixels.data.slice(), pixels.width, pixels.height);
      enhance(copy.data);
      ctx.putImageData(copy, 0, 0);
    } else ctx.putImageData(pixels, 0, 0);
    draft.improved = improved;
    get("#color").setAttribute("aria-pressed", String(!improved));
    get("#enhance").setAttribute("aria-pressed", String(improved));
  }

  async function align(signal: AbortSignal) {
    const input = source.getContext("2d")!.getImageData(0, 0, source.width, source.height);
    const copy = await rectify(input, draft!.points, signal);
    signal.throwIfAborted();
    result.width = copy.width;
    result.height = copy.height;
    pixels = new ImageData(copy.data, copy.width, copy.height);
    draft!.preview = true;
    compare(draft!.improved);
  }

  function load(input?: File, restore?: Draft) {
    return perform(input ? "Открываем снимок…" : "Ждём камеру…", async signal => {
      if (restore) restoring = signal;
      const selected = input ?? await shoot(signal, root);
      await run(async () => {
        const next = await openFrame(selected, signal);
        if (signal.aborted) {
          release(next.canvas);
          return;
        }
        clearPreview();
        source.replaceWith(next.canvas);
        release(source);
        source = next.canvas;
        source.setAttribute("aria-label", "Исходный снимок");
        draft = restore ?? {
          file: selected, points: next.points, alpha: next.alpha, preview: false, improved: false,
          hint: next.found ? "Мы нашли лист. Проверьте, все ли края на месте."
            : "Границы неясны. Выбран весь кадр. Укажите углы вручную или переснимите лист.",
        };
        if (restore?.preview) await align(signal);
      }, signal);
    }, restore ? undefined : ".corner", input ? "#choose" : "#camera");
  }

  function receive(files: File[]) {
    if (!files.length) return;
    if (files.length > 1) {
      error.textContent = "Выберите один снимок.";
      error.hidden = false;
      refresh();
      if (!draft && !job) get("#choose").focus();
      return;
    }
    // Вставка и перенос доступны сразу после возврата, пока декодируется прошлый кадр.
    if (job && job.signal === restoring) cancel();
    if (!job) void load(files[0]);
  }

  get("#choose").onclick = () => file.click();
  get("#restore").onclick = () => {
    if (draft) void load(draft.file, draft);
  };
  file.onchange = () => {
    receive(Array.from(file.files ?? []));
    file.value = "";
  };
  get("#camera").onclick = () => void load();
  get("#stop").onclick = () => {
    cancel();
    if (!draft) get("#camera").focus();
  };
  get("#full").onclick = () => {
    draft!.points = frame(source.width, source.height);
    draft!.hint = "Выбран весь кадр.";
    refresh();
  };
  get("#rectify").onclick = () => void perform("Выравниваем лист…", s => run(align, s), "#color");
  get("#color").onclick = () => compare(false);
  get("#enhance").onclick = () => compare(true);
  get("#edit").onclick = () => {
    draft!.preview = false;
    clearPreview();
    refresh();
    get(".corner").focus();
  };
  get("#send-pdf").onclick = () => void perform("Готовим страницу…", async signal => {
    const blob = await run(s => encode(result, "image/png", undefined, s), signal);
    signal.throwIfAborted();
    const scan = original(new File([blob], "Скан.png", { type: blob.type }));
    await send({ to: "photo-pdf", images: [scan] }, signal);
  });
  get("#send-ocr").onclick = () => void perform("Готовим страницу…", async signal => {
    const blob = await run(s => encode(result, "image/png", undefined, s), signal);
    signal.throwIfAborted();
    const scan = original(new File([blob], "Скан.png", { type: blob.type }));
    await send({ to: "ocr", image: scan }, signal);
  });

  function clear() {
    draft = undefined;
    release(source);
    clearPreview();
    error.hidden = true;
    refresh();
  }
  get("#remove").onclick = () => {
    clear();
    get("#camera").focus();
  };

  function suspend() {
    life.abort();
    cancel();
    release(source);
    clearPreview();
    root.remove();
  }
  return {
    activate(host) {
      life = new AbortController();
      host.replaceChildren(root);
      bindInputs(root, receive, life.signal);
      refresh();
      if (draft) void load(draft.file, draft);
    },
    suspend,
    dispose() {
      suspend();
      clear();
    },
  };
}
