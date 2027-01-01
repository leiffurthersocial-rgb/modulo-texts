export type ShareResult =
  | { status: 'shared' | 'cancelled' | 'unsupported' }
  | { status: 'failed'; reason: string };

type Sharer = Partial<Pick<Navigator, 'canShare' | 'share'>>;

/**
 * Opens the system share sheet. Safari only allows this straight after a tap, so the file must be
 * ready before the tap: call this directly from the click handler.
 */
export async function shareFile(file: File, nav: Sharer = navigator): Promise<ShareResult> {
  const data = { files: [file] };
  if (!nav.share || !nav.canShare?.(data)) return { status: 'unsupported' };
  try {
    await nav.share(data);
    return { status: 'shared' };
  } catch (error) {
    const reason = error instanceof Error || error instanceof DOMException ? error.name : String(error);
    return reason === 'AbortError' ? { status: 'cancelled' } : { status: 'failed', reason };
  }
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
