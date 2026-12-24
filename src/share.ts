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
