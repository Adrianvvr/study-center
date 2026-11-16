export const PDF_COLORS = ['#1f1f1f', '#e5484d', '#3e63dd', '#30a46c', '#f5a524', '#a855f7']

export type NormRect = [number, number, number, number]

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n))
const round4 = (n: number): number => Math.round(n * 10000) / 10000

interface RawNormRect {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Agrupa rectángulos por línea visual (solapamiento vertical) y fusiona fragmentos
 * adyacentes de la misma línea, manteniendo columnas separadas intactas.
 */
export function mergeLineRects(raw: RawNormRect[]): NormRect[] {
  if (raw.length === 0) return []

  const lines: RawNormRect[][] = []
  for (const r of raw) {
    let targetLine: RawNormRect[] | null = null
    for (let i = lines.length - 1; i >= 0; i--) {
      const ref = lines[i][0]
      const overlapY = Math.min(ref.y + ref.h, r.y + r.h) - Math.max(ref.y, r.y)
      const minH = Math.min(ref.h, r.h)
      const maxH = Math.max(ref.h, r.h)
      if (minH > 0 && overlapY > minH * 0.45 && maxH / minH < 2.2) {
        targetLine = lines[i]
        break
      }
    }
    if (targetLine) targetLine.push(r)
    else lines.push([r])
  }

  const merged: NormRect[] = []
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x)
    let cur = { ...line[0] }
    for (let i = 1; i < line.length; i++) {
      const next = line[i]
      const gap = next.x - (cur.x + cur.w)
      const lineH = Math.max(cur.h, next.h)
      if (gap <= lineH * 1.4) {
        const right = Math.max(cur.x + cur.w, next.x + next.w)
        const bottom = Math.max(cur.y + cur.h, next.y + next.h)
        cur.x = Math.min(cur.x, next.x)
        cur.y = Math.min(cur.y, next.y)
        cur.w = right - cur.x
        cur.h = bottom - cur.y
      } else {
        merged.push([round4(cur.x), round4(cur.y), round4(cur.w), round4(cur.h)])
        cur = { ...next }
      }
    }
    merged.push([round4(cur.x), round4(cur.y), round4(cur.w), round4(cur.h)])
  }

  return merged
}

/**
 * Extrae los rectángulos normalizados (0-1) y el texto seleccionado dentro de una
 * capa `.textLayer` concreta a partir de un `Selection` del navegador.
 */
export function extractHighlightFromSelection(
  textLayerEl: HTMLElement,
  selection: Selection
): { rects: NormRect[]; text: string } | null {
  if (selection.rangeCount === 0 || selection.isCollapsed) return null
  const pageRect = textLayerEl.getBoundingClientRect()
  if (pageRect.width <= 0 || pageRect.height <= 0) return null

  const rawRects: RawNormRect[] = []
  const textParts: string[] = []

  for (let i = 0; i < selection.rangeCount; i++) {
    const range = selection.getRangeAt(i)
    if (!range.intersectsNode(textLayerEl)) continue

    const clipped = document.createRange()
    clipped.selectNodeContents(textLayerEl)
    if (range.compareBoundaryPoints(Range.START_TO_START, clipped) > 0) {
      clipped.setStart(range.startContainer, range.startOffset)
    }
    if (range.compareBoundaryPoints(Range.END_TO_END, clipped) < 0) {
      clipped.setEnd(range.endContainer, range.endOffset)
    }

    const partText = clipped.toString().replace(/\s+/g, ' ').trim()
    if (!partText) continue
    textParts.push(partText)

    const walker = document.createTreeWalker(textLayerEl, NodeFilter.SHOW_TEXT)
    let node: Node | null
    while ((node = walker.nextNode())) {
      if (!clipped.intersectsNode(node)) continue
      const textNode = node as Text
      const parentEl = textNode.parentElement
      if (!parentEl || parentEl.closest('.endOfContent')) continue
      const start = node === clipped.startContainer ? clipped.startOffset : 0
      const end = node === clipped.endContainer ? clipped.endOffset : textNode.length
      if (start >= end) continue
      if (!textNode.data.slice(start, end).trim()) continue

      const sub = document.createRange()
      sub.setStart(textNode, start)
      sub.setEnd(textNode, end)
      for (const rect of sub.getClientRects()) {
        if (rect.width < 1 || rect.height < 1) continue
        const x = clamp((rect.left - pageRect.left) / pageRect.width, 0, 1)
        const y = clamp((rect.top - pageRect.top) / pageRect.height, 0, 1)
        const right = clamp((rect.right - pageRect.left) / pageRect.width, 0, 1)
        const bottom = clamp((rect.bottom - pageRect.top) / pageRect.height, 0, 1)
        const w = right - x
        const h = bottom - y
        if (w > 0 && h > 0) rawRects.push({ x, y, w, h })
      }
    }
  }

  const rects = mergeLineRects(rawRects)
  const text = textParts.join(' ').trim()
  if (rects.length === 0 || !text) return null
  return { rects, text }
}
