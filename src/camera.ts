import { checkSize, targetSize } from "./photo";
export async function capture(
  signal: AbortSignal,
  root: HTMLElement,
  preferred?: { width: number; height: number },
): Promise<ImageBitmap> {
  if (signal.aborted) throw new DOMException("Отмена", "AbortError");
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Камера недоступна. Выберите файл");
  const pending = navigator.mediaDevices
    .getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        ...(preferred && { width: { ideal: preferred.width }, height: { ideal: preferred.height } }),
      },
      audio: false,
    })
    .catch((error) => {
      if (error.name === "NotAllowedError" || error.name === "SecurityError")
        throw new Error("Нет доступа к камере");
      if (error.name === "NotFoundError" || error.name === "NotReadableError")
        throw new Error("Камера недоступна");
      throw error;
    });
  const stream = await Promise.race([
    pending.then((result) => {
      if (signal.aborted) {
        result.getTracks().forEach((track) => track.stop());
        throw new DOMException("Отмена", "AbortError");
      }
      return result;
    }),
    new Promise<never>((_, reject) =>
      signal.addEventListener("abort", () => reject(new DOMException("Отмена", "AbortError")), {
        once: true,
      }),
    ),
  ]);
  const stop = () => stream.getTracks().forEach((track) => track.stop());
  if (signal.aborted) {
    stop();
    throw new DOMException("Отмена", "AbortError");
  }
  signal.addEventListener("abort", stop, { once: true });
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", "Камера");
  dialog.innerHTML =
    '<h2>Камера</h2><video autoplay playsinline muted></video><div class="actions"><button id="cancel-camera">Отмена</button><button class="primary" id="take-photo" disabled>Снять фото</button></div>';
  root.append(dialog);
  const video = dialog.querySelector("video")!;
  const takePhoto = dialog.querySelector<HTMLButtonElement>("#take-photo")!;
  video.addEventListener(
    "loadeddata",
    () => {
      takePhoto.disabled = false;
    },
    { once: true },
  );
  video.srcObject = stream;
  try {
    dialog.showModal();
    await new Promise<void>((resolve, reject) => {
      const cancel = () => reject(new DOMException("Отмена", "AbortError"));
      signal.addEventListener("abort", cancel, { once: true });
      dialog.addEventListener("cancel", cancel, { once: true });
      dialog.querySelector("#cancel-camera")!.addEventListener("click", cancel, { once: true });
      dialog
        .querySelector("#take-photo")!
        .addEventListener("click", () => resolve(), { once: true });
    });
    checkSize(video.videoWidth, video.videoHeight);
    const [resizeWidth, resizeHeight] = targetSize(video.videoWidth, video.videoHeight);
    return await createImageBitmap(video, {
      resizeWidth,
      resizeHeight,
      resizeQuality: "high",
    });
  } finally {
    stop();
    signal.removeEventListener("abort", stop);
    video.srcObject = null;
    dialog.remove();
  }
}
