export type Tool = "measure" | "compress" | "photo-pdf" | "resize" | "hide" | "scanner";
export type ImageRef = Readonly<{
  id: string;
  original: File;
  blob: Blob;
  name: string;
  kind: "original" | "compressed" | "converted" | "marked";
  parentId?: string;
}>;
let serial = 0;
export function original(file: File): ImageRef {
  return { id: String(++serial), original: file, blob: file, name: file.name, kind: "original" };
}
export function derive(
  parent: ImageRef,
  blob: Blob,
  name: string,
  kind: ImageRef["kind"],
): ImageRef {
  return { id: String(++serial), original: parent.original, blob, name, kind, parentId: parent.id };
}
export function asFile(ref: ImageRef) {
  return ref.blob instanceof File && ref.name === ref.blob.name
    ? ref.blob
    : new File([ref.blob], ref.name, { type: ref.blob.type });
}
