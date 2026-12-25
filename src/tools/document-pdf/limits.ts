export const limits = {
  files: 20,
  fileBytes: 32 * 1024 * 1024,
  totalBytes: 64 * 1024 * 1024,
  pages: 500,
  outputBytes: 96 * 1024 * 1024,
};

export function compatibilityWarning(bytes: number) {
  return bytes > limits.fileBytes
    ? "Размер больше 32 МиБ. «Объединить PDF» и «Разделить PDF» не смогут открыть этот файл. Скачайте документ. Если у вас есть исходные фото, соберите из них меньшие PDF частями."
    : "";
}

export function checkSize(files: readonly { size: number }[]) {
  if (files.length > limits.files) throw Error(`За один раз можно выбрать до ${limits.files} PDF.`);
  if (files.some(file => file.size > limits.fileBytes)) throw Error("Один PDF не должен превышать 32 МиБ. Выберите меньший файл. Если есть исходные фото, соберите из них PDF частями.");
  if (files.reduce((sum, file) => sum + file.size, 0) > limits.totalBytes)
    throw Error("Общий размер PDF не должен превышать 64 МиБ.");
}

export function checkPages(pages: number) {
  if (pages < 1 || pages > limits.pages) throw Error(`Допустимо от 1 до ${limits.pages} страниц.`);
}
