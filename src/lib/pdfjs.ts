import * as pdfjs from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc

export { pdfjs }

/** Número de páginas de un PDF. Lanza si el archivo no es un PDF válido. */
export async function countPages(blob: Blob): Promise<number> {
  const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) })
  try {
    return (await task.promise).numPages
  } finally {
    void task.destroy()
  }
}
