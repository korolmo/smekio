export type ShareResult = 'requested' | 'cancelled' | 'unavailable' | 'failed';

export async function shareFile(file: File): Promise<ShareResult> {
  try {
    const data = { files: [file] };
    if (!isSecureContext || !navigator.share || !navigator.canShare?.(data)) return 'unavailable';
    await navigator.share(data);
    return 'requested';
  } catch (error) {
    return (error as Error).name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

export function bindResultShare(
  button: HTMLButtonElement,
  status: HTMLElement,
  name: string,
  getBlob: () => Blob | undefined,
) {
  let current: Blob | undefined;
  let file: File | undefined;
  let busy = false;
  function refresh() {
    const blob = getBlob();
    if (blob !== current) {
      current = blob;
      file = blob && new File([blob], name, { type: blob.type });
      status.textContent = "";
      busy = false;
    }
    let supported = false;
    try {
      supported = !!file && isSecureContext && !!navigator.share &&
        !!navigator.canShare?.({ files: [file] });
    } catch { /* Скачивание доступно независимо от системной отправки. */ }
    button.hidden = !supported;
    button.disabled = busy;
  }
  button.onclick = async () => {
    if (!file || current !== getBlob() || busy || button.hidden) return;
    const selected = file;
    busy = button.disabled = true;
    status.textContent = "";
    const result = await shareFile(selected);
    if (file !== selected || current !== getBlob()) return;
    busy = false;
    status.textContent = {
      requested: "Файл передан системному меню.",
      cancelled: "Отправка отменена.",
      unavailable: "Отправка недоступна. Скачайте файл.",
      failed: "Не удалось поделиться. Скачайте файл.",
    }[result];
    refresh();
  };
  return refresh;
}
