let tail = Promise.resolve();
// Браузер может закончить декодирование после отмены. Освобождение входит в работу.
export function run<T>(work: (signal: AbortSignal) => Promise<T>, signal: AbortSignal): Promise<T> {
  const result = tail.then(() => {
    signal.throwIfAborted();
    return work(signal);
  });
  tail = result.then(
    () => {},
    () => {},
  );
  return result;
}
