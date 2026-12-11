import { promises as fs } from 'fs'
import { PDFParse } from 'pdf-parse'

const MAX_PDF_BYTES = 25 * 1024 * 1024 // 25 MB para no sobrecargar portátiles con poca RAM
const MAX_CACHE_ENTRIES = 6

export interface ExtractedPdfText {
  text: string
  pages: number
}

interface CacheEntry {
  mtimeMs: number
  size: number
  value: ExtractedPdfText
}

const pdfCache = new Map<string, CacheEntry>()

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

/**
 * Extrae y cachea en memoria el texto plano de un PDF en el Main Process usando `pdf-parse`.
 * Si el archivo local no ha cambiado (`mtimeMs` + `size`), las consultas sucesivas son instantáneas.
 */
export async function extractPdfText(source: {
  pdfPath?: string
  pdfBytes?: Uint8Array
}): Promise<ExtractedPdfText> {
  let data: Uint8Array
  let cacheKey: string | null = null
  let statMeta: { mtimeMs: number; size: number } | null = null

  if (source.pdfPath) {
    if (!source.pdfPath.toLowerCase().endsWith('.pdf')) {
      throw new Error('La ruta seleccionada no corresponde a un archivo PDF válido.')
    }
    const stat = await fs.stat(source.pdfPath)
    if (stat.size > MAX_PDF_BYTES) {
      throw new Error('El PDF supera el límite de 25 MB para extracción de texto.')
    }
    const cached = pdfCache.get(source.pdfPath)
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      return cached.value
    }
    const buf = await fs.readFile(source.pdfPath)
    data = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
    cacheKey = source.pdfPath
    statMeta = { mtimeMs: stat.mtimeMs, size: stat.size }
  } else if (source.pdfBytes && source.pdfBytes.byteLength > 0) {
    if (source.pdfBytes.byteLength > MAX_PDF_BYTES) {
      throw new Error('El PDF supera el límite de 25 MB para extracción de texto.')
    }
    data = source.pdfBytes
  } else {
    throw new Error('No se ha proporcionado ningún archivo PDF para analizar.')
  }

  const parser = new PDFParse({ data })
  try {
    const result = await parser.getText()
    const extracted: ExtractedPdfText = {
      text: normalizeExtractedText(result.text ?? ''),
      pages: result.total ?? 0
    }
    if (cacheKey && statMeta) {
      if (pdfCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = pdfCache.keys().next().value
        if (oldest) pdfCache.delete(oldest)
      }
      pdfCache.set(cacheKey, { ...statMeta, value: extracted })
    }
    return extracted
  } finally {
    await parser.destroy().catch(() => {})
  }
}
