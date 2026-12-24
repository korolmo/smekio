export interface GestureHandlers {
  down(event: PointerEvent): void;
  move(event: PointerEvent): void;
  finish(event: PointerEvent, cancelled: boolean): void;
}

export function bindGestures(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  handlers: GestureHandlers,
): void {
  canvas.addEventListener("pointerdown", handlers.down, { signal });
  canvas.addEventListener("pointermove", handlers.move, { signal });
  // После pointerup под пальцем уже может оказаться кнопка открывшейся формы.
  // События указателя обработаны, дополнительный click касания не нужен.
  canvas.addEventListener("touchend", (event) => event.preventDefault(), {
    passive: false, signal,
  });
  canvas.addEventListener(
    "pointerup",
    (event) => handlers.finish(event, false),
    { signal },
  );
  canvas.addEventListener(
    "pointercancel",
    (event) => handlers.finish(event, true),
    { signal },
  );
  canvas.addEventListener(
    "lostpointercapture",
    (event) => handlers.finish(event, true),
    { signal },
  );
}
