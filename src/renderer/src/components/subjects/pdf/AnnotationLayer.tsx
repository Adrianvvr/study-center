import { useCallback, useEffect, useRef, useState } from 'react'
import { Maximize2, X } from 'lucide-react'
import type { PdfAnnotation, PdfImage, PdfStroke, PdfText } from '../../../../../shared/types'

export type AnnotationTool = 'none' | 'pen' | 'highlighter' | 'text'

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
  onChange: (updater: (prev: PdfAnnotation[]) => PdfAnnotation[]) => void
  /** En modo lectura no se muestran controles de edición ni se permiten interacciones */
  readOnly?: boolean
}

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n))

/** Tamaños de letra habituales (pt, a escala 1) */
const FONT_SIZES = [8, 10, 12, 14, 16, 18, 24, 32, 48, 72]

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
  onChange,
  readOnly = false
}: Props): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const live = useRef<PdfStroke | null>(null)
  const drag = useRef<{
    id: string
    sx: number
    sy: number
    ox: number
    oy: number
    moved: boolean
    editable: boolean
  } | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const resize = useRef<{
    id: string
    kind: 'text' | 'image'
    sx: number
    sy: number
    ow: number
    oh: number
  } | null>(null)

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    for (const it of items) if (it.kind === 'stroke') drawStroke(ctx, it, width, height)
    if (live.current) drawStroke(ctx, live.current, width, height)
  }, [items, width, height])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    redraw()
  }, [width, height, redraw])

  // El foco se da DESPUÉS de que el navegador termine de procesar el clic; si se hace
  // durante el pointerdown, el propio clic se lo quita y la nota se descarta al instante.
  useEffect(() => {
    if (!editingId) return
    const t = setTimeout(() => {
      const el = textareaRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }, 0)
    return () => clearTimeout(t)
  }, [editingId])

  const point = (e: React.PointerEvent<HTMLElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect()
    return [
      clamp((e.clientX - r.left) / r.width, 0, 1),
      clamp((e.clientY - r.top) / r.height, 0, 1)
    ]
  }

  const drawing = (tool === 'pen' || tool === 'highlighter') && !readOnly
  const textInteractive = (tool === 'text' || tool === 'none') && !readOnly

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!drawing || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    live.current = {
      id: crypto.randomUUID(),
      kind: 'stroke',
      tool,
      color,
      width: size / baseWidth,
      points: [point(e)]
    }
    redraw()
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!live.current) return
    live.current.points.push(point(e))
    redraw()
  }
  const onUp = (): void => {
    const stroke = live.current
    live.current = null
    if (stroke) onChange((prev) => [...prev, stroke])
  }

  /** Clic en un hueco con la herramienta de texto: crea una nota ahí mismo. */
  const addText = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (tool !== 'text' || e.target !== e.currentTarget || e.button !== 0) return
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
    onChange((prev) => [...prev, t])
    setEditingId(t.id)
  }

  const setText = (id: string, text: string): void =>
    onChange((prev) =>
      prev.map((it) => (it.id === id && it.kind === 'text' ? { ...it, text } : it))
    )

  const removeItem = (id: string): void => onChange((prev) => prev.filter((it) => it.id !== id))

  const finishEdit = (id: string): void => {
    setEditingId((cur) => (cur === id ? null : cur))
    // Una nota vacía se descarta
    onChange((prev) =>
      prev.filter((it) => !(it.id === id && it.kind === 'text' && !it.text.trim()))
    )
  }

  // Arrastrar una nota la mueve; un clic sin arrastrar la edita
  const onItemDown = (
    e: React.PointerEvent<HTMLDivElement>,
    t: PdfText | PdfImage,
    active = textInteractive
  ): void => {
    if (!active || e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      id: t.id,
      sx: e.clientX,
      sy: e.clientY,
      ox: t.x,
      oy: t.y,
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
    d.moved = true
    const nx = clamp(d.ox + dx / width, 0, 0.97)
    const ny = clamp(d.oy + dy / height, 0, 0.98)
    onChange((prev) =>
      prev.map((it) =>
        it.id === d.id && it.kind !== 'stroke' ? { ...it, x: nx, y: ny } : it
      )
    )
  }
  const onItemUp = (): void => {
    const d = drag.current
    drag.current = null
    if (d && !d.moved && d.editable) setEditingId(d.id)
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
    const box = e.currentTarget.parentElement?.getBoundingClientRect()
    if (!box) return
    e.currentTarget.setPointerCapture(e.pointerId)
    resize.current = { id, kind, sx: e.clientX, sy: e.clientY, ow: box.width, oh: box.height }
  }
  const onResizeMove = (e: React.PointerEvent<HTMLElement>): void => {
    const r = resize.current
    if (!r) return
    const wpx = Math.max(r.kind === 'image' ? 32 : 56, r.ow + e.clientX - r.sx)
    const hpx = Math.max(28, r.oh + e.clientY - r.sy)
    onChange((prev) =>
      prev.map((it) => {
        if (it.id !== r.id) return it
        if (it.kind === 'image') return { ...it, w: clamp(wpx / width, 0.03, 1) }
        if (it.kind === 'text') return { ...it, w: clamp(wpx / width, 0.05, 1), h: clamp(hpx / height, 0.02, 1) }
        return it
      })
    )
  }
  const onResizeUp = (): void => {
    resize.current = null
  }

  const resizeHandle = (id: string, kind: 'text' | 'image'): React.JSX.Element => (
    <span
      role="separator"
      aria-label="Cambiar tamaño"
      title="Arrastra para cambiar el tamaño"
      onPointerDown={(e) => onResizeDown(e, id, kind)}
      onPointerMove={onResizeMove}
      onPointerUp={onResizeUp}
      onPointerCancel={onResizeUp}
      className="absolute -right-2 -bottom-2 hidden h-4 w-4 cursor-nwse-resize items-center justify-center rounded-full bg-accent text-bg shadow group-hover:flex"
    >
      <Maximize2 size={9} />
    </span>
  )

  const texts = items.filter((it): it is PdfText => it.kind === 'text')
  const images = items.filter((it): it is PdfImage => it.kind === 'image')

  const patchText = (id: string, p: Partial<PdfText>): void =>
    onChange((prev) => prev.map((it) => (it.id === id && it.kind === 'text' ? { ...it, ...p } : it)))

  /** Barra de formato (tamaño, negrita, cursiva, subrayado, color) sobre la celda de texto. */
  const formatBar = (t: PdfText): React.JSX.Element => {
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
      onPointerDown: (e: React.PointerEvent) => e.stopPropagation()
    }
    return (
      <div
        className={`absolute bottom-full left-0 z-20 pb-1 ${
          editingId === t.id ? 'flex' : 'hidden group-hover:flex'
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
          <button type="button" aria-label="Reducir tamaño" className={btn(false)} onClick={() => setSize(idx - 1)} {...keep}>
            −
          </button>
          {/* Tamaño de fuente editable a mano */}
          <input
            type="number"
            min={1}
            max={400}
            value={Math.round(pt)}
            aria-label="Tamaño de letra"
            title="Escribe el tamaño en puntos y pulsa Intro"
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setSizeByValue(Number(e.target.value))}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            className="w-8 rounded bg-transparent text-center tabular-nums outline-none hover:border hover:border-line focus:border focus:border-accent"
          />
          <button type="button" aria-label="Aumentar tamaño" className={btn(false)} onClick={() => setSize(idx + 1)} {...keep}>
            +
          </button>
          <span className="mx-0.5 h-4 w-px bg-line" />
          <button type="button" aria-label="Negrita" aria-pressed={!!t.bold} className={`${btn(!!t.bold)} font-bold`} onClick={() => patchText(t.id, { bold: !t.bold })} {...keep}>
            B
          </button>
          <button type="button" aria-label="Cursiva" aria-pressed={!!t.italic} className={`${btn(!!t.italic)} italic`} onClick={() => patchText(t.id, { italic: !t.italic })} {...keep}>
            I
          </button>
          <button type="button" aria-label="Subrayado" aria-pressed={!!t.underline} className={`${btn(!!t.underline)} underline`} onClick={() => patchText(t.id, { underline: !t.underline })} {...keep}>
            U
          </button>
          <span className="mx-0.5 h-4 w-px bg-line" />
          {/* Selector de color de texto */}
          <label
            title="Color del texto"
            aria-label="Color del texto"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => e.stopPropagation()}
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
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => patchText(t.id, { color: e.target.value })}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
        </div>
      </div>
    )
  }
  // Las fotos se mueven con la herramienta de selección (la de texto tapa su capa)
  const imgInteractive = tool === 'none' && !readOnly

  return (
    <>
      {/* Fotos pegadas: debajo del lienzo para que los garabatos queden por encima */}
      <div
        style={{ width, height }}
        className="pointer-events-none absolute inset-0"
      >
        {images.map((im) => (
          <div
            key={im.id}
            onPointerDown={(e) => onItemDown(e, im, imgInteractive)}
            onPointerMove={onItemMove}
            onPointerUp={onItemUp}
            onPointerCancel={onItemUp}
            style={{
              left: `${im.x * 100}%`,
              top: `${im.y * 100}%`,
              width: `${im.w * 100}%`,
              aspectRatio: `${1 / im.ratio}`,
              pointerEvents: imgInteractive ? 'auto' : 'none'
            }}
            className={`group absolute select-none ${
              imgInteractive ? 'cursor-grab hover:outline hover:outline-dashed' : ''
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
                  className="absolute -top-2.5 -right-2.5 hidden h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white shadow group-hover:flex"
                >
                  <X size={12} />
                </button>
                {resizeHandle(im.id, 'image')}
              </>
            )}
          </div>
        ))}
      </div>
      <canvas
        ref={canvasRef}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        style={{
          width,
          height,
          touchAction: drawing ? 'none' : 'auto',
          pointerEvents: drawing ? 'auto' : 'none',
          cursor: drawing ? 'crosshair' : 'default'
        }}
        className="absolute inset-0"
      />
      <div
        onPointerDown={addText}
        style={{ width, height, pointerEvents: tool === 'text' ? 'auto' : 'none' }}
        className={`absolute inset-0 ${tool === 'text' ? 'cursor-text' : ''}`}
      >
        {texts.map((t) => {
          const sized = t.w !== undefined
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
          return editingId === t.id ? (
            <div key={t.id} style={pos} className="group absolute">
              {formatBar(t)}
              <textarea
                ref={textareaRef}
                value={t.text}
                onChange={(e) => setText(t.id, e.target.value)}
                onBlur={() => finishEdit(t.id)}
                onKeyDown={(e) => {
                  // El teclado es del texto: no activar atajos globales (espacio = Pomodoro…)
                  e.stopPropagation()
                  if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey)))
                    e.currentTarget.blur()
                }}
                onPointerDown={(e) => e.stopPropagation()}
                rows={1}
                placeholder="Escribe…"
                spellCheck={false}
                style={{ ...typo, pointerEvents: 'auto' }}
                className={`min-w-28 resize-none rounded border border-dashed border-current bg-white/70 p-0.5 outline-none placeholder:text-black/30 ${
                  sized ? 'h-full w-full' : '[field-sizing:content]'
                }`}
              />
            </div>
          ) : (
            <div
              key={t.id}
              onPointerDown={(e) => onItemDown(e, t)}
              onPointerMove={onItemMove}
              onPointerUp={onItemUp}
              onPointerCancel={onItemUp}
              style={{ ...pos, ...typo, pointerEvents: textInteractive ? 'auto' : 'none' }}
              className={`group absolute rounded p-0.5 break-words whitespace-pre-wrap select-none ${
                textInteractive
                  ? 'cursor-grab hover:bg-white/40 hover:outline hover:outline-dashed'
                  : ''
              }`}
            >
              <span className={`block overflow-hidden ${sized ? 'h-full' : ''}`}>{t.text}</span>
              {textInteractive && (
                <>
                  {formatBar(t)}
                  <button
                    type="button"
                    aria-label="Eliminar nota"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => removeItem(t.id)}
                    className="absolute -top-2.5 -right-2.5 hidden h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white shadow group-hover:flex"
                  >
                    <X size={12} />
                  </button>
                  {resizeHandle(t.id, 'text')}
                </>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
