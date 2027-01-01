import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

/** Draws one page of a PDF and returns how many pages it has. */
export async function drawPage(pdf: Uint8Array, pageNumber: number, canvas: HTMLCanvasElement): Promise<number> {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  GlobalWorkerOptions.workerSrc = workerUrl;
  const task = getDocument({ data: pdf.slice() }); // PDF.js takes ownership of what it is given
  try {
    const document = await task.promise;
    const page = await document.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 2 });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, viewport }).promise;
    return document.numPages;
  } finally {
    await task.destroy();
  }
}
