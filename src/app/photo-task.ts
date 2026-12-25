import type { Frame } from "../tools/requirements/frame";

export type PhotoDraft = {
  file: File;
  w: number;
  h: number;
  kind: string;
  kb?: number;
  frame?: Frame;
  matte?: string;
  matteConfirmed?: boolean;
  preview?: { blob: Blob; w: number; h: number; kind: string; matte?: string };
};

export function matchingPreview(draft: PhotoDraft, w: number, h: number, kind: string, limit?: number) {
  const preview = draft.preview;
  return preview && preview.w === w && preview.h === h && preview.kind === kind &&
    (limit === undefined || preview.blob.size <= limit) ? preview : undefined;
}

export function samePhotoDraft(a: PhotoDraft, b: PhotoDraft) {
  return a.file === b.file && a.w === b.w && a.h === b.h && a.kind === b.kind && a.kb === b.kb &&
    a.matte === b.matte && a.matteConfirmed === b.matteConfirmed &&
    JSON.stringify(a.frame) === JSON.stringify(b.frame) && a.preview?.blob === b.preview?.blob;
}

export type PhotoTask = {
  current(): PhotoDraft | undefined;
  adopt(draft: PhotoDraft): Promise<void>;
  discard(): void;
  isSeries?(): boolean;
};

export const photoTasks = {
  compress: "Сжать фото",
  resize: "Изменить размер и формат",
  requirements: "Фото по требованиям",
} as const;
export type PhotoTaskId = keyof typeof photoTasks;

export function taskNavigation(current: PhotoTaskId | "compress-series") {
  const nav = document.createElement("nav");
  nav.className = "photo-task-nav";
  nav.setAttribute("aria-label", "Задача подготовки фото");
  const shortLabels: Record<string, string> = { compress: "Сжатие", resize: "Размер", requirements: "Условия", "compress-series": "Серия" };
  for (const [id, label] of [...Object.entries(photoTasks), ["compress-series", "Серия и ZIP"]]) {
    const link = document.createElement("a");
    link.href = "#/" + id;
    link.dataset.photoTask = id;
    link.setAttribute("aria-label", label);
    const full = document.createElement("span"), short = document.createElement("span");
    full.textContent = label;
    short.textContent = shortLabels[id];
    short.className = "photo-task-short";
    link.append(full, short);
    if (id === current) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  return nav;
}
