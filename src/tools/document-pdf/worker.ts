import { makeSearchable } from "../ocr/searchable";
import type { Request, Reply } from "./client";
import { editPdf, extractPdf, extractPdfGroups, inspectPdf, mergePdfs } from "./operations";
import { checkSize } from "./limits";
import { create } from "../../files/zip";

const scope = self as unknown as {
  onmessage: (event: MessageEvent<Request>) => void;
  postMessage(message: Reply, transfer?: Transferable[]): void;
};
scope.onmessage = async ({ data }) => {
  try {
    checkSize(data.files);
    const bytes = await Promise.all(data.files.map(async file => new Uint8Array(await file.arrayBuffer())));
    if (data.kind === "archive") {
      const files = await extractPdfGroups(bytes[0], data.groups);
      if (files.length !== data.names.length) throw Error("Проверьте имена файлов.");
      const value = await create(files.map((file, i) => ({
        blob: new Blob([file as Uint8Array<ArrayBuffer>], { type: "application/pdf" }),
        name: data.names[i],
      })));
      scope.postMessage({ value });
      return;
    }
    const value = data.kind === "inspect" ? await inspectPdf(bytes[0])
      : data.kind === "searchable" ? await makeSearchable(bytes[0], data.pages)
      : data.kind === "merge" ? await mergePdfs(bytes)
        : data.kind === "edit" ? await editPdf(bytes[0], data.pages)
          : await extractPdf(bytes[0], data.pages);
    scope.postMessage({ value }, typeof value === "number" ? [] : [value.buffer]);
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : "Не удалось обработать PDF." });
  }
};
