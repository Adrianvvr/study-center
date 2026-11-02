import * as pdfjs from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc

export { pdfjs }

/** Número de páginas de un PDF. Lanza si el archivo no es un PDF válido. */
export async function countPages(source: Uint8Array | Blob): Promise<number> {
  const data =
    source instanceof Uint8Array
      ? source.byteOffset === 0 && source.byteLength === source.buffer.byteLength
        ? source
        : new Uint8Array(source)
      : new Uint8Array(await source.arrayBuffer())
  const task = pdfjs.getDocument({ data })
  try {
    const doc = await task.promise
    const numPages = doc.numPages
    await doc.cleanup()
    return numPages
  } finally {
    void task.destroy()
  }
}
