import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Maximize2, Trash2, X } from 'lucide-react'
import type {
  PdfAnnotation,
  PdfHighlight,
  PdfImage,
  PdfStroke,
  PdfText
} from '../../../shared/types'
import { PDF_COLORS } from './highlightGeometry'

export type AnnotationTool = 'none' | 'pen' | 'highlighter' | 'eraser' | 'text'

interface Props {
  /** Tamaño CSS de la página renderizada */
  width: number
  height: number
  items: PdfAnnotation[]
  tool: AnnotationTool
  color: string
  /** Grosor del trazo / tamaño de texto en px a escala 1 (relativo al ancho de la página) */
  size: number
  /** Ancho de página a escala 1, para normalizar grosores y textos */
  baseWidth: number
  /** Capa de texto PDF.js sobre la página (para seleccionar subrayados existentes) */
  textLayerRef?: React.RefObject<HTMLDivElement | null>
  onChange: (
    updater: (prev: PdfAnnotation[]) => PdfAnnotation[],
    opts?: { transient?: boolean }
  ) => void
  /** En modo lectura no se muestran controles de edición ni se permiten interacciones */
  readOnly?: boolean
}

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n))

/** Tamaños de letra habituales (pt, a escala 1) */
const FONT_SIZES = [8, 10, 12, 14, 16, 18, 24, 32, 48, 72]

/** Distancia en unidades normalizadas de ancho entre un punto P y el segmento AB. */
function distPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  aspect: number
): number {
  const dx = bx - ax
  const dy = (by - ay) * aspect
  const lenSq = dx * dx + dy * dy
  const t = lenSq === 0 ? 0 : clamp(((px - ax) * dx + (py - ay) * aspect * dy) / lenSq, 0, 1)
  const cx = ax + t * (bx - ax)
  const cy = ay + t * (by - ay)
  return Math.hypot(px - cx, (py - cy) * aspect)
}

/**
 * Subdivide los tramos largos de un trazo para que el borrador a mano pueda partir
 * una línea limpiamente por donde pasa el cursor sin borrar toda la recta de golpe.
 */
function densifyPoints(
  pts: [number, number][],
  maxStep: number,
  aspect: number
): [number, number][] {
  if (pts.length < 2) return pts
  const out: [number, number][] = [pts[0]]
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i]
    const [x1, y1] = pts[i + 1]
    const dist = Math.hypot(x1 - x0, (y1 - y0) * aspect)
    if (dist > maxStep) {
      const steps = Math.min(64, Math.ceil(dist / maxStep))
      for (let s = 1; s < steps; s++) {
        const k = s / steps
        out.push([x0 + (x1 - x0) * k, y0 + (y1 - y0) * k])
      }
    }
    out.push(pts[i + 1])
  }
  return out
}

/**
 * Aplica el borrador a mano a lo largo del segmento [p1, p2].
 * Si el borrador atraviesa un trazo por la mitad, lo divide en dos trazos independientes.
 */
function eraseStrokesAtSegment(
  items: PdfAnnotation[],
  p1: [number, number],
  p2: [number, number],
  radiusNorm: number,
  aspect: number
): { next: PdfAnnotation[]; changed: boolean } {
  let changed = false
  const next: PdfAnnotation[] = []
  const minX = Math.min(p1[0], p2[0])
  const maxX = Math.max(p1[0], p2[0])
  const minY = Math.min(p1[1], p2[1])
  const maxY = Math.max(p1[1], p2[1])
  const step = Math.max(0.004, radiusNorm * 0.45)

  for (const it of items) {
    if (it.kind === 'highlight') {
      const padX = radiusNorm
      const padY = radiusNorm / (aspect || 1)
      let hit = false
      for (let s = 0; s <= 8 && !hit; s++) {
        const k = s / 8
        const px = p1[0] + (p2[0] - p1[0]) * k
        const py = p1[1] + (p2[1] - p1[1]) * k
        hit = it.rects.some(
          ([rx, ry, rw, rh]) =>
            px >= rx - padX && px <= rx + rw + padX && py >= ry - padY && py <= ry + rh + padY
        )
      }
      if (hit) changed = true
      else next.push(it)
      continue
    }
    if (it.kind !== 'stroke') {
      next.push(it)
      continue
    }
    const hitR = radiusNorm + it.width * 0.5
    const hitRY = hitR / (aspect || 1)

    // Descarte rápido por bounding box
    let sMinX = Infinity
    let sMaxX = -Infinity
    let sMinY = Infinity
    let sMaxY = -Infinity
    for (const [x, y] of it.points) {
      if (x < sMinX) sMinX = x
      if (x > sMaxX) sMaxX = x
      if (y < sMinY) sMinY = y
      if (y > sMaxY) sMaxY = y
    }
    if (
      sMaxX < minX - hitR ||
      sMinX > maxX + hitR ||
      sMaxY < minY - hitRY ||
      sMinY > maxY + hitRY
    ) {
      next.push(it)
      continue
    }

    const dense = densifyPoints(it.points, step, aspect)
    const chunks: [number, number][][] = []
    let currentChunk: [number, number][] = []
    let strokeTouched = false

    for (const pt of dense) {
      const d = distPointToSegment(pt[0], pt[1], p1[0], p1[1], p2[0], p2[1], aspect)
      if (d <= hitR) {
        strokeTouched = true
        if (currentChunk.length > 0) {
          chunks.push(currentChunk)
          currentChunk = []
        }
      } else {
        currentChunk.push(pt)
      }
    }
    if (currentChunk.length > 0) {
      chunks.push(currentChunk)
    }

    if (!strokeTouched) {
      next.push(it)
      continue
    }

    changed = true
    chunks.forEach((chunk, idx) => {
      if (chunk.length > 0) {
        next.push({
          ...it,
          id: idx === 0 ? it.id : crypto.randomUUID(),
          points: chunk
        })
      }
    })
  }

  return { next, changed }
}

function drawStroke(ctx: CanvasRenderingContext2D, s: PdfStroke, w: number, h: number): void {
  const pts = s.points
  if (pts.length === 0) return
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = s.color
  ctx.fillStyle = s.color
  ctx.lineWidth = s.width * w
  ctx.globalAlpha = s.tool === 'highlighter' ? 0.35 : 1
  if (pts.length === 1) {
    ctx.beginPath()
    ctx.arc(pts[0][0] * w, pts[0][1] * h, (s.width * w) / 2, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // Un único path por trazo: el resaltador no se oscurece donde se solapa consigo mismo
    ctx.beginPath()
    ctx.moveTo(pts[0][0] * w, pts[0][1] * h)
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = ((pts[i][0] + pts[i + 1][0]) / 2) * w
      const my = ((pts[i][1] + pts[i + 1][1]) / 2) * h
      ctx.quadraticCurveTo(pts[i][0] * w, pts[i][1] * h, mx, my)
    }
    const last = pts[pts.length - 1]
    ctx.lineTo(last[0] * w, last[1] * h)
    ctx.stroke()
  }
  ctx.restore()
}

/**
 * Lienzo superpuesto a la página: dibujo libre en <canvas> y notas de texto en HTML.
 * Todo se guarda en coordenadas normalizadas (0-1), por lo que se mantiene en su
 * posición exacta con cualquier zoom.
 */
export default function AnnotationLayer({
  width,
  height,
  items,
  tool,
  color,
  size,
  baseWidth,
  textLayerRef,
  onChange,
  readOnly = false
}: Props): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const live = useRef<PdfStroke | null>(null)
  const erasing = useRef<{ last: [number, number]; changed: boolean } | null>(null)
  const eraserCursor = useRef<[number, number] | null>(null)
  const drag = useRef<{
    id: string
    el: HTMLDivElement
    sx: number
    sy: number
    ox: number
    oy: number
    nx: number
    ny: number
    moved: boolean
    editable: boolean
  } | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [fontSizeDraft, setFontSizeDraft] = useState<{ id: string; val: string } | null>(null)
  const resize = useRef<{
    id: string
    kind: 'text' | 'image'
    el: HTMLElement
    sx: number
    sy: number
    ow: number
    oh: number
    nw: number
    nh: number
    origWStyle: string
    origHStyle: string
    moved: boolean
  } | null>(null)

  const isEraser = tool === 'eraser' && !readOnly
  // El subrayador trabaja seleccionando texto real en .textLayer, no pintando a mano
  const drawing = tool === 'pen' && !readOnly
  const canvasInteractive = drawing || isEraser
  const textInteractive = (tool === 'text' || tool === 'none') && !readOnly
  const imgInteractive = tool === 'none' && !readOnly
  const highlightSelectable = (tool === 'highlighter' || tool === 'none') && !readOnly
  const eraserRadiusNorm = (size * 3.5) / (baseWidth || 595)

  const { strokes, highlights, texts, images } = useMemo(() => {
    const s: PdfStroke[] = []
    const hl: PdfHighlight[] = []
    const t: PdfText[] = []
    const im: PdfImage[] = []
    for (const it of items) {
      if (it.kind === 'stroke') s.push(it)
      else if (it.kind === 'highlight') hl.push(it)
      else if (it.kind === 'text') t.push(it)
      else if (it.kind === 'image') im.push(it)
    }
    return { strokes: s, highlights: hl, texts: t, images: im }
  }, [items])

  const needCanvas = strokes.length > 0 || canvasInteractive

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    for (const st of strokes) drawStroke(ctx, st, width, height)
    if (live.current) drawStroke(ctx, live.current, width, height)

    // Indicador circular del borrador a mano
    if (isEraser && eraserCursor.current) {
      const [cx, cy] = eraserCursor.current
      const rPx = Math.max(4, eraserRadiusNorm * width)
      ctx.save()
      ctx.beginPath()
      ctx.arc(cx * width, cy * height, rPx, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
      ctx.fill()
      ctx.lineWidth = 1.5
      ctx.strokeStyle = 'rgba(229, 72, 77, 0.85)'
      ctx.stroke()
      ctx.restore()
    }
  }, [strokes, width, height, isEraser, eraserRadiusNorm])

  useEffect(() => {
    if (!needCanvas) return
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    return () => {
      canvas.width = 0
      canvas.height = 0
    }
  }, [needCanvas, width, height])

  useEffect(() => {
    if (!needCanvas) return
    redraw()
  }, [needCanvas, redraw])

  const activeEditingId = textInteractive ? editingId : null
  const selectedItem = selectedId ? items.find((it) => it.id === selectedId) : undefined
  const activeSelectedId =
    selectedItem &&
    ((selectedItem.kind === 'text' && textInteractive) ||
      (selectedItem.kind === 'image' && imgInteractive) ||
      (selectedItem.kind === 'highlight' && highlightSelectable))
      ? selectedItem.id
      : null
  const selectedHighlight =
    selectedItem?.kind === 'highlight' && activeSelectedId === selectedItem.id ? selectedItem : null

  // Clic (sin arrastrar) sobre un subrayado existente para cambiar su color o borrarlo
  useEffect(() => {
    const el = textLayerRef?.current
    if (!el || !highlightSelectable || highlights.length === 0) return
    const onClick = (e: MouseEvent): void => {
      const sel = window.getSelection()
      if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) return
      const nx = (e.clientX - r.left) / r.width
      const ny = (e.clientY - r.top) / r.height
      for (let i = highlights.length - 1; i >= 0; i--) {
        const hl = highlights[i]
        if (
          hl.rects.some(
            ([rx, ry, rw, rh]) => nx >= rx && nx <= rx + rw && ny >= ry && ny <= ry + rh
          )
        ) {
          setSelectedId(hl.id)
          return
        }
      }
    }
    el.addEventListener('click', onClick)
    return () => el.removeEventListener('click', onClick)
  }, [textLayerRef, highlightSelectable, highlights])

  // Si sale de la herramienta borrador, limpiar el cursor circular del lienzo
  useEffect(() => {
    if (!isEraser && eraserCursor.current) {
      eraserCursor.current = null
      redraw()
    }
  }, [isEraser, redraw])

  // Deseleccionar el texto al hacer clic fuera de su contenedor o al pulsar Escape
  useEffect(() => {
    const activeId = activeSelectedId ?? activeEditingId
    if (!activeId) return
    const onDocDown = (e: PointerEvent): void => {
      const target = e.target as HTMLElement | null
      if (!target) return
      const inside = target.closest(`[data-ann-item="${activeId}"]`)
      if (!inside) {
        if (activeEditingId === activeId) {
          setEditingId(null)
          onChange((prev) =>
            prev.filter((it) => !(it.id === activeId && it.kind === 'text' && !it.text.trim()))
          )
        }
        setSelectedId(null)
      }
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        if (activeEditingId === activeId) {
          setEditingId(null)
          onChange((prev) =>
            prev.filter((it) => !(it.id === activeId && it.kind === 'text' && !it.text.trim()))
          )
        }
        setSelectedId(null)
        return
      }
      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        activeSelectedId === activeId &&
        !activeEditingId &&
        !(e.target as HTMLElement | null)?.matches('input,textarea,select')
      ) {
        e.preventDefault()
        setSelectedId(null)
        onChange((prev) => prev.filter((it) => it.id !== activeId))
      }
    }
    document.addEventListener('pointerdown', onDocDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDocDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [activeSelectedId, activeEditingId, onChange])

  // El foco se da DESPUÉS de que el navegador termine de procesar el clic; si se hace
  // durante el pointerdown, el propio clic se lo quita y la nota se descarta al instante.
  useEffect(() => {
    if (!activeEditingId) return
    const t = setTimeout(() => {
      const el = textareaRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }, 0)
    return () => clearTimeout(t)
  }, [activeEditingId])

  const point = (e: React.PointerEvent<HTMLElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect()
    return [
      clamp((e.clientX - r.left) / r.width, 0, 1),
      clamp((e.clientY - r.top) / r.height, 0, 1)
    ]
  }

  const applyErase = (p1: [number, number], p2: [number, number]): void => {
    const aspect = height / (width || 1)
    onChange(
      (prev) => {
        const res = eraseStrokesAtSegment(prev, p1, p2, eraserRadiusNorm, aspect)
        if (res.changed && erasing.current) {
          erasing.current.changed = true
        }
        return res.changed ? res.next : prev
      },
      { transient: true }
    )
  }

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!canvasInteractive || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const pt = point(e)
    if (isEraser) {
      eraserCursor.current = pt
      erasing.current = { last: pt, changed: false }
      applyErase(pt, pt)
      redraw()
      return
    }
    if (tool === 'pen') {
      live.current = {
        id: crypto.randomUUID(),
        kind: 'stroke',
        tool,
        color,
        width: size / baseWidth,
        points: [pt]
      }
      redraw()
    }
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const pt = point(e)
    if (isEraser) {
      eraserCursor.current = pt
      if (erasing.current) {
        applyErase(erasing.current.last, pt)
        erasing.current.last = pt
      }
      redraw()
      return
    }
    if (!live.current) return
    const prevPt = live.current.points[live.current.points.length - 1]
    if (prevPt && Math.hypot((pt[0] - prevPt[0]) * width, (pt[1] - prevPt[1]) * height) < 1) {
      return
    }
    live.current.points.push(pt)
    redraw()
  }
  const onUp = (): void => {
    if (erasing.current) {
      const hadChanges = erasing.current.changed
      erasing.current = null
      if (hadChanges) {
        onChange((prev) => prev)
      }
      return
    }
    const stroke = live.current
    live.current = null
    if (stroke) onChange((prev) => [...prev, stroke])
  }
  const onLeave = (): void => {
    if (eraserCursor.current) {
      eraserCursor.current = null
      redraw()
    }
  }

  /** Clic en un hueco con la herramienta de texto: crea una nota ahí mismo. */
  const addText = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.target !== e.currentTarget || e.button !== 0) return
    if (tool !== 'text') {
      setSelectedId(null)
      return
    }
    e.preventDefault()
    const [x, y] = point(e)
    const t: PdfText = {
      id: crypto.randomUUID(),
      kind: 'text',
      x: Math.min(x, 0.95),
      y: Math.min(y, 0.97),
      text: '',
      color,
      size: (10 + size * 2) / baseWidth
    }
    onChange((prev) => [...prev, t], { transient: true })
    setSelectedId(t.id)
    setEditingId(t.id)
  }

  const setText = (id: string, text: string): void =>
    onChange(
      (prev) => prev.map((it) => (it.id === id && it.kind === 'text' ? { ...it, text } : it)),
      { transient: true }
    )

  const removeItem = (id: string): void => {
    if (selectedId === id) setSelectedId(null)
    if (editingId === id) setEditingId(null)
    onChange((prev) => prev.filter((it) => it.id !== id))
  }

  const finishEdit = (id: string, keepSelected = true): void => {
    setEditingId((cur) => (cur === id ? null : cur))
    // Una nota vacía se descarta; si tiene texto se confirma en el historial
    onChange((prev) => {
      const target = prev.find((it) => it.id === id && it.kind === 'text') as PdfText | undefined
      if (target && !target.text.trim()) {
        if (selectedId === id) setSelectedId(null)
        return prev.filter((it) => it.id !== id)
      }
      if (!keepSelected && selectedId === id) setSelectedId(null)
      return prev
    })
  }

  // Arrastrar una nota o foto la mueve sin re-renderizar React en cada frame (GPU translate3d)
  const onItemDown = (
    e: React.PointerEvent<HTMLDivElement>,
    t: PdfText | PdfImage,
    active = textInteractive
  ): void => {
    if (!active || e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    setSelectedId(t.id)
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      id: t.id,
      el: e.currentTarget,
      sx: e.clientX,
      sy: e.clientY,
      ox: t.x,
      oy: t.y,
      nx: t.x,
      ny: t.y,
      moved: false,
      editable: t.kind === 'text'
    }
  }
  const onItemMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    if (!d.moved) {
      d.moved = true
      d.el.style.willChange = 'transform'
      d.el.style.cursor = 'grabbing'
    }
    const nx = clamp(d.ox + dx / width, 0, 0.97)
    const ny = clamp(d.oy + dy / height, 0, 0.98)
    d.nx = nx
    d.ny = ny
    const tx = (nx - d.ox) * width
    const ty = (ny - d.oy) * height
    d.el.style.transform = `translate3d(${tx}px, ${ty}px, 0)`
  }
  const onItemUp = (commit = true): void => {
    const d = drag.current
    drag.current = null
    if (!d) return
    d.el.style.transform = ''
    d.el.style.willChange = ''
    d.el.style.cursor = ''
    setSelectedId(d.id)
    if (d.moved && commit) {
      d.el.style.left = `${d.nx * 100}%`
      d.el.style.top = `${d.ny * 100}%`
      const { id, nx, ny } = d
      onChange((prev) =>
        prev.map((it) =>
          it.id === id && (it.kind === 'text' || it.kind === 'image') ? { ...it, x: nx, y: ny } : it
        )
      )
    } else if (!d.moved && d.editable && commit) {
      setEditingId(d.id)
    }
  }

  // Esquina inferior derecha: arrastrar para agrandar / reducir la celda o la foto
  const onResizeDown = (
    e: React.PointerEvent<HTMLElement>,
    id: string,
    kind: 'text' | 'image'
  ): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    setSelectedId(id)
    const parent = e.currentTarget.parentElement
    const box = parent?.getBoundingClientRect()
    if (!parent || !box) return
    e.currentTarget.setPointerCapture(e.pointerId)
    resize.current = {
      id,
      kind,
      el: parent,
      sx: e.clientX,
      sy: e.clientY,
      ow: box.width,
      oh: box.height,
      nw: box.width / (width || 1),
      nh: box.height / (height || 1),
      origWStyle: parent.style.width,
      origHStyle: parent.style.height,
      moved: false
    }
  }
  const onResizeMove = (e: React.PointerEvent<HTMLElement>): void => {
    const r = resize.current
    if (!r) return
    r.moved = true
    const wpx = Math.max(r.kind === 'image' ? 32 : 56, r.ow + e.clientX - r.sx)
    const hpx = Math.max(28, r.oh + e.clientY - r.sy)
    r.nw = clamp(wpx / width, r.kind === 'image' ? 0.03 : 0.05, 1)
    r.nh = clamp(hpx / height, 0.02, 1)
    r.el.style.width = `${r.nw * 100}%`
    if (r.kind === 'text') {
      r.el.style.height = `${r.nh * 100}%`
    }
  }
  const onResizeUp = (commit = true): void => {
    const r = resize.current
    if (!r) return
    resize.current = null
    if (!r.moved || !commit) {
      r.el.style.width = r.origWStyle
      r.el.style.height = r.origHStyle
      return
    }
    const { id, kind, nw, nh } = r
    onChange((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it
        if (kind === 'image' && it.kind === 'image') return { ...it, w: nw }
        if (kind === 'text' && it.kind === 'text') return { ...it, w: nw, h: nh }
        return it
      })
    )
  }

  const resizeHandle = (id: string, kind: 'text' | 'image', active = false): React.JSX.Element => (
    <span
      role="separator"
      aria-label="Cambiar tamaño"
      title="Arrastra para cambiar el tamaño"
      onPointerDown={(e) => onResizeDown(e, id, kind)}
      onPointerMove={onResizeMove}
      onPointerUp={() => onResizeUp(true)}
      onPointerCancel={() => onResizeUp(false)}
      className={`absolute -right-2 -bottom-2 h-4 w-4 cursor-nwse-resize items-center justify-center rounded-full bg-accent text-bg shadow ${
        active ? 'flex' : 'hidden group-hover:flex'
      }`}
    >
      <Maximize2 size={9} />
    </span>
  )

  const patchText = (id: string, p: Partial<PdfText>): void => {
    setSelectedId(id)
    onChange((prev) =>
      prev.map((it) => (it.id === id && it.kind === 'text' ? { ...it, ...p } : it))
    )
  }

  /** Barra de formato (tamaño, negrita, cursiva, subrayado, color) sobre la celda de texto. */
  const formatBar = (t: PdfText, isPinned: boolean): React.JSX.Element => {
    const pt = t.size * baseWidth
    const idx = FONT_SIZES.reduce(
      (best, s, i) => (Math.abs(s - pt) < Math.abs(FONT_SIZES[best] - pt) ? i : best),
      0
    )
    const setSize = (i: number): void =>
      patchText(t.id, { size: FONT_SIZES[clamp(i, 0, FONT_SIZES.length - 1)] / baseWidth })
    const setSizeByValue = (v: number): void => {
      if (!Number.isFinite(v) || v < 1) return
      patchText(t.id, { size: Math.max(1, Math.round(v)) / baseWidth })
    }
    const btn = (on: boolean): string =>
      `flex h-6 min-w-6 items-center justify-center rounded px-1 text-xs transition ${
        on ? 'bg-accent text-bg' : 'hover:bg-accent-soft'
      }`
    // mousedown/pointerdown no deben quitar el foco al texto ni iniciar un arrastre
    const keep = {
      onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
      onPointerDown: (e: React.PointerEvent) => {
        e.stopPropagation()
        setSelectedId(t.id)
      }
    }
    return (
      <div
        onPointerDown={(e) => {
          e.stopPropagation()
          setSelectedId(t.id)
        }}
        className={`absolute bottom-full left-0 z-20 pb-2 ${
          isPinned ? 'flex' : 'hidden group-hover:flex'
        }`}
        style={{
          fontSize: 12,
          lineHeight: 1,
          fontWeight: 400,
          fontStyle: 'normal',
          textDecoration: 'none'
        }}
      >
        <div className="flex items-center gap-0.5 rounded-lg border border-line bg-surface-strong p-0.5 whitespace-nowrap text-ink shadow-lg">
          <button
            type="button"
            aria-label="Reducir tamaño"
            className={btn(false)}
            onClick={() => setSize(idx - 1)}
            {...keep}
          >
            −
          </button>
          {/* Tamaño de fuente editable a mano */}
          <input
            type="number"
            min={1}
            max={400}
            value={fontSizeDraft?.id === t.id ? fontSizeDraft.val : String(Math.round(pt))}
            aria-label="Tamaño de letra"
            title="Escribe el tamaño en puntos y pulsa Intro"
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => {
              e.stopPropagation()
              setSelectedId(t.id)
            }}
            onFocus={(e) => {
              setSelectedId(t.id)
              setFontSizeDraft({ id: t.id, val: String(Math.round(pt)) })
              e.currentTarget.select()
            }}
            onChange={(e) => {
              const raw = e.target.value
              setFontSizeDraft({ id: t.id, val: raw })
              const parsed = Number(raw)
              if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 1 && parsed <= 400) {
                setSizeByValue(parsed)
              }
            }}
            onBlur={() => {
              if (fontSizeDraft?.id === t.id && fontSizeDraft.val.trim() !== '') {
                const parsed = Number(fontSizeDraft.val)
                if (Number.isFinite(parsed)) setSizeByValue(clamp(parsed, 1, 400))
              }
              setFontSizeDraft((cur) => (cur?.id === t.id ? null : cur))
            }}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') e.currentTarget.blur()
              else if (e.key === 'Escape') {
                setFontSizeDraft(null)
                e.currentTarget.blur()
              }
            }}
            className="w-9 rounded bg-transparent text-center tabular-nums outline-none hover:border hover:border-line focus:border focus:border-accent"
          />
          <button
            type="button"
            aria-label="Aumentar tamaño"
            className={btn(false)}
            onClick={() => setSize(idx + 1)}
            {...keep}
          >
            +
          </button>
          <span className="mx-0.5 h-4 w-px bg-line" />
          <button
            type="button"
            aria-label="Negrita"
            aria-pressed={!!t.bold}
            className={`${btn(!!t.bold)} font-bold`}
            onClick={() => patchText(t.id, { bold: !t.bold })}
            {...keep}
          >
            B
          </button>
          <button
            type="button"
            aria-label="Cursiva"
            aria-pressed={!!t.italic}
            className={`${btn(!!t.italic)} italic`}
            onClick={() => patchText(t.id, { italic: !t.italic })}
            {...keep}
          >
            I
          </button>
          <button
            type="button"
            aria-label="Subrayado"
            aria-pressed={!!t.underline}
            className={`${btn(!!t.underline)} underline`}
            onClick={() => patchText(t.id, { underline: !t.underline })}
            {...keep}
          >
            U
          </button>
          <span className="mx-0.5 h-4 w-px bg-line" />
          {/* Selector de color de texto */}
          <label
            title="Color del texto"
            aria-label="Color del texto"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.stopPropagation()
              setSelectedId(t.id)
            }}
            className="relative flex h-6 w-6 cursor-pointer items-center justify-center rounded hover:bg-accent-soft"
            style={{ color: t.color }}
          >
            <span
              className="h-4 w-4 rounded-full border border-black/20 shadow-sm"
              style={{ background: t.color }}
            />
            <input
              type="color"
              value={t.color}
              onMouseDown={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                e.stopPropagation()
                setSelectedId(t.id)
              }}
              onChange={(e) => patchText(t.id, { color: e.target.value })}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
        </div>
      </div>
    )
  }

  return (
    <>
      {/* Subrayados de texto real: blend multiply para que el texto negro siga 100% nítido */}
      {highlights.length > 0 && (
        <div
          style={{ width, height, mixBlendMode: 'multiply' }}
          className="pointer-events-none absolute inset-0 z-[1]"
        >
          {highlights.map((hl) =>
            hl.rects.map(([rx, ry, rw, rh], idx) => (
              <div
                key={`${hl.id}-${idx}`}
                style={{
                  left: `${rx * 100}%`,
                  top: `${ry * 100}%`,
                  width: `${rw * 100}%`,
                  height: `${rh * 100}%`,
                  backgroundColor: hl.color,
                  opacity: hl.color.toLowerCase() === '#1f1f1f' ? 0.22 : 0.38
                }}
                className="absolute rounded-[2px]"
              />
            ))
          )}
        </div>
      )}

      {/* Marco y minicontrol flotante del subrayado seleccionado */}
      {selectedHighlight && selectedHighlight.rects.length > 0 && (
        <div style={{ width, height }} className="pointer-events-none absolute inset-0 z-20">
          {selectedHighlight.rects.map(([rx, ry, rw, rh], idx) => (
            <div
              key={`sel-${selectedHighlight.id}-${idx}`}
              style={{
                left: `${rx * 100}%`,
                top: `${ry * 100}%`,
                width: `${rw * 100}%`,
                height: `${rh * 100}%`
              }}
              className="absolute rounded-[2px] ring-2 ring-accent-strong"
            />
          ))}
          {(() => {
            const [fx, fy, , fh] = selectedHighlight.rects[0]
            const placeBelow = fy < 0.08
            return (
              <div
                data-ann-item={selectedHighlight.id}
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => e.stopPropagation()}
                style={{
                  left: `${Math.min(fx, 0.72) * 100}%`,
                  top: `${(placeBelow ? fy + fh : fy) * 100}%`
                }}
                className={`pointer-events-auto absolute flex items-center gap-1 rounded-lg border border-line bg-surface-strong px-1.5 py-1 text-ink shadow-lg ${
                  placeBelow ? 'mt-1.5' : '-translate-y-full -mt-1.5'
                }`}
              >
                {PDF_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Cambiar subrayado a color ${c}`}
                    aria-pressed={selectedHighlight.color === c}
                    onClick={() =>
                      onChange((prev) =>
                        prev.map((it) =>
                          it.id === selectedHighlight.id && it.kind === 'highlight'
                            ? { ...it, color: c }
                            : it
                        )
                      )
                    }
                    style={{ background: c }}
                    className={`h-4 w-4 rounded-full transition hover:scale-110 ${
                      selectedHighlight.color === c
                        ? 'ring-2 ring-accent-strong ring-offset-1 ring-offset-transparent'
                        : ''
                    }`}
                  />
                ))}
                <span className="mx-0.5 h-3.5 w-px bg-line" />
                <button
                  type="button"
                  aria-label="Eliminar subrayado"
                  title="Eliminar subrayado (Supr)"
                  onClick={() => removeItem(selectedHighlight.id)}
                  className="rounded p-0.5 text-muted transition hover:bg-red-500/15 hover:text-red-400"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            )
          })()}
        </div>
      )}

      {/* Fotos pegadas: debajo del lienzo para que los garabatos queden por encima */}
      {images.length > 0 && (
        <div style={{ width, height }} className="pointer-events-none absolute inset-0 z-10">
          {images.map((im) => {
            const isImgSelected = activeSelectedId === im.id && imgInteractive
            return (
              <div
                key={im.id}
                data-ann-item={im.id}
                onPointerDown={(e) => onItemDown(e, im, imgInteractive)}
                onPointerMove={onItemMove}
                onPointerUp={() => onItemUp(true)}
                onPointerCancel={() => onItemUp(false)}
                style={{
                  left: `${im.x * 100}%`,
                  top: `${im.y * 100}%`,
                  width: `${im.w * 100}%`,
                  aspectRatio: `${1 / im.ratio}`,
                  touchAction: imgInteractive ? 'none' : 'auto',
                  pointerEvents: imgInteractive ? 'auto' : 'none'
                }}
                className={`group absolute select-none ${
                  imgInteractive
                    ? `cursor-grab hover:outline hover:outline-dashed ${
                        isImgSelected ? 'outline outline-dashed outline-accent' : ''
                      }`
                    : ''
                }`}
              >
                <img src={im.src} alt="Foto pegada" draggable={false} className="h-full w-full" />
                {imgInteractive && (
                  <>
                    <button
                      type="button"
                      aria-label="Eliminar foto"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => removeItem(im.id)}
                      className={`absolute -top-2.5 -right-2.5 h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white shadow ${
                        isImgSelected ? 'flex' : 'hidden group-hover:flex'
                      }`}
                    >
                      <X size={12} />
                    </button>
                    {resizeHandle(im.id, 'image', isImgSelected)}
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
      {needCanvas && (
        <canvas
          ref={canvasRef}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onPointerLeave={onLeave}
          style={{
            width,
            height,
            touchAction: canvasInteractive ? 'none' : 'auto',
            pointerEvents: canvasInteractive ? 'auto' : 'none',
            cursor: isEraser ? 'cell' : drawing ? 'crosshair' : 'default'
          }}
          className="absolute inset-0 z-[11]"
        />
      )}
      {(texts.length > 0 || tool === 'text') && (
        <div
          onPointerDown={addText}
          style={{ width, height, pointerEvents: tool === 'text' ? 'auto' : 'none' }}
          className={`absolute inset-0 z-[12] ${tool === 'text' ? 'cursor-text' : ''}`}
        >
          {texts.map((t) => {
            const sized = t.w !== undefined
            const isPinned =
              (activeSelectedId === t.id || activeEditingId === t.id) && textInteractive
            const pos: React.CSSProperties = {
              left: `${t.x * 100}%`,
              top: `${t.y * 100}%`,
              maxWidth: sized ? undefined : `${(1 - t.x) * 100}%`,
              width: sized ? `${t.w! * 100}%` : undefined,
              height: sized && t.h !== undefined ? `${t.h * 100}%` : undefined
            }
            const typo: React.CSSProperties = {
              color: t.color,
              fontSize: t.size * width,
              lineHeight: 1.25,
              fontWeight: t.bold ? 700 : 400,
              fontStyle: t.italic ? 'italic' : 'normal',
              textDecoration: t.underline ? 'underline' : 'none'
            }
            return activeEditingId === t.id ? (
              <div key={t.id} data-ann-item={t.id} style={pos} className="group absolute">
                {formatBar(t, true)}
                <textarea
                  ref={textareaRef}
                  value={t.text}
                  onChange={(e) => setText(t.id, e.target.value)}
                  onBlur={(e) => {
                    const nextFocus = e.relatedTarget as HTMLElement | null
                    if (nextFocus && nextFocus.closest(`[data-ann-item="${t.id}"]`)) {
                      return
                    }
                    finishEdit(t.id, true)
                  }}
                  onKeyDown={(e) => {
                    // El teclado es del texto: no activar atajos globales (espacio = Pomodoro…)
                    e.stopPropagation()
                    if (e.key === 'Escape') {
                      finishEdit(t.id, false)
                    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      finishEdit(t.id, true)
                    }
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    setSelectedId(t.id)
                  }}
                  rows={1}
                  placeholder="Escribe…"
                  aria-label="Texto de la anotación"
                  spellCheck={false}
                  style={{ ...typo, pointerEvents: 'auto' }}
                  className={`min-w-28 resize-none rounded border border-dashed border-current bg-white/75 p-0.5 outline-none placeholder:text-black/30 ${
                    sized ? 'h-full w-full' : '[field-sizing:content]'
                  }`}
                />
                <button
                  type="button"
                  aria-label="Eliminar nota"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => removeItem(t.id)}
                  className="absolute -top-2.5 -right-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white shadow"
                >
                  <X size={12} />
                </button>
                {resizeHandle(t.id, 'text', true)}
              </div>
            ) : (
              <div
                key={t.id}
                data-ann-item={t.id}
                onPointerDown={(e) => onItemDown(e, t)}
                onPointerMove={onItemMove}
                onPointerUp={() => onItemUp(true)}
                onPointerCancel={() => onItemUp(false)}
                style={{
                  ...pos,
                  ...typo,
                  touchAction: textInteractive ? 'none' : 'auto',
                  pointerEvents: textInteractive ? 'auto' : 'none'
                }}
                className={`group absolute rounded p-0.5 break-words whitespace-pre-wrap select-none ${
                  textInteractive
                    ? `cursor-grab hover:bg-white/40 hover:outline hover:outline-dashed ${
                        isPinned ? 'bg-white/45 outline outline-dashed outline-accent' : ''
                      }`
                    : ''
                }`}
              >
                <span className={`block overflow-hidden ${sized ? 'h-full' : ''}`}>{t.text}</span>
                {textInteractive && (
                  <>
                    {formatBar(t, isPinned)}
                    <button
                      type="button"
                      aria-label="Eliminar nota"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => removeItem(t.id)}
                      className={`absolute -top-2.5 -right-2.5 h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white shadow ${
                        isPinned ? 'flex' : 'hidden group-hover:flex'
                      }`}
                    >
                      <X size={12} />
                    </button>
                    {resizeHandle(t.id, 'text', isPinned)}
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
