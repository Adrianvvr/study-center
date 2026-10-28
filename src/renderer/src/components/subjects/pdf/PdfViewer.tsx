import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Eye,
  Highlighter,
  Maximize,
  MousePointer2,
  Minimize,
  PanelLeftClose,
  PanelLeftOpen,
  Pen,
  Pencil,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
  MoveHorizontal,
  ImagePlus,
  ClipboardPaste
} from 'lucide-react'
import type {
  PdfAnnotation,
  PdfAnnotations,
  PdfDocMeta,
  PdfImage
} from '../../../../../shared/types'
import { pdfjs } from '../../../lib/pdfjs'
import {
  getDocData,
  loadAnnotations,
  saveAnnotations,
  saveAnnotationsSync
} from '../../../lib/pdfStore'
import AnnotationLayer, { type AnnotationTool } from './AnnotationLayer'

const COLORS = ['#1f1f1f', '#e5484d', '#3e63dd', '#30a46c', '#f5a524', '#a855f7']
const SIZES = [2, 4, 6]
const MIN_SCALE = 0.01
const MAX_SCALE = 4
const PAGE_PADDING = 56

const TOOLS: { id: AnnotationTool; label: string; icon: React.ReactNode }[] = [
  { id: 'none', label: 'Leer / mover notas', icon: <MousePointer2 size={15} /> },
  { id: 'pen', label: 'Lápiz', icon: <Pen size={15} /> },
  { id: 'highlighter', label: 'Subrayador', icon: <Highlighter size={15} /> },
  { id: 'text', label: 'Texto: clic en la página y escribe', icon: <Type size={15} /> }
]

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

const isTyping = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || ['TEXTAREA', 'INPUT', 'SELECT'].includes(el.tagName))
}

/**
 * Lee una imagen (Blob o data URL) y la devuelve como data URL; si es muy grande la reduce.
 * Se usa FileReader/data: porque la CSP de la app no permite blob: en img-src.
 */
async function readImage(
  source: Blob | string
): Promise<{ src: string; width: number; height: number } | null> {
  try {
    const url =
      typeof source === 'string'
        ? source
        : await new Promise<string>((resolve, reject) => {
            const r = new FileReader()
            r.onload = () => resolve(r.result as string)
            r.onerror = () => reject(r.error)
            r.readAsDataURL(source)
          })
    const img = new Image()
    img.src = url
    await img.decode()
    const MAX = 1600
    const k = Math.min(1, MAX / img.naturalWidth)
    const width = Math.round(img.naturalWidth * k)
    const height = Math.round(img.naturalHeight * k)
    if (k === 1) return { src: url, width, height }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')?.drawImage(img, 0, 0, width, height)
    return { src: canvas.toDataURL('image/png'), width, height }
  } catch {
    return null
  }
}

interface Props {
  doc: PdfDocMeta
  /** Se llama con el nº de páginas cuando aún no estaba guardado */
  onPages: (pages: number) => void
  sidebarOpen: boolean
  onToggleSidebar: () => void
  expanded: boolean
  onToggleExpanded: () => void
}

/** Visor PDF.js: paginación, zoom, ajuste al ancho y capa de anotaciones persistente. */
export default function PdfViewer({
  doc,
  onPages,
  sidebarOpen,
  onToggleSidebar,
  expanded,
  onToggleExpanded
}: Props): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pageNum, setPageNum] = useState(1)
  const [fit, setFit] = useState(true)
  const [scale, setScale] = useState(1.25)
  const [containerW, setContainerW] = useState(0)
  const [dims, setDims] = useState({ w: 0, h: 0, base: 1 })

  const [viewMode, setViewMode] = useState<'view' | 'edit'>('edit')
  const [tool, setTool] = useState<AnnotationTool>('none')
  const [color, setColor] = useState(COLORS[1])
  const [sizeIdx, setSizeIdx] = useState(1)

  const [ann, setAnn] = useState<PdfAnnotations>({})
  const [loaded, setLoaded] = useState(false)
  const [status, setStatus] = useState<SaveStatus>('idle')
  const dirty = useRef(false)
  const annRef = useRef(ann)
  const onPagesRef = useRef(onPages)
  const docRef = useRef(doc)
  useEffect(() => {
    onPagesRef.current = onPages
    docRef.current = doc
  })

  // Cargar el PDF y sus anotaciones
  useEffect(() => {
    let cancelled = false
    let task: PDFDocumentLoadingTask | null = null
    ;(async () => {
      try {
        const [raw, saved] = await Promise.all([
          getDocData(docRef.current),
          loadAnnotations(doc.id)
        ])
        const docPath = docRef.current.path
        if (!raw)
          throw new Error(
            docPath
              ? `No se encontró el archivo en:\n${docPath}\n¿Se movió o se eliminó? Vuelve a añadirlo desde su nueva ubicación.`
              : 'No se encontró el archivo en el almacenamiento local.'
          )
        // pdf.js transfiere (vacía) el buffer: se le pasa siempre una copia nueva
        const data = new Uint8Array(raw)
        task = pdfjs.getDocument({ data })
        const loadedPdf = await task.promise
        if (cancelled) return
        annRef.current = saved
        setAnn(saved)
        setLoaded(true)
        setPdf(loadedPdf)
        onPagesRef.current(loadedPdf.numPages)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'No se pudo abrir el PDF.')
      }
    })()
    return () => {
      cancelled = true
      void task?.destroy()
    }
  }, [doc.id])

  // Ancho disponible (cambia al plegar/desplegar la barra lateral o al maximizar)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setContainerW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Renderizar la página actual
  useEffect(() => {
    if (!pdf || containerW === 0) return
    let cancelled = false
    let task: RenderTask | undefined
    ;(async () => {
      const page = await pdf.getPage(pageNum)
      const canvas = canvasRef.current
      if (cancelled || !canvas) return
      const base = page.getViewport({ scale: 1 }).width
      const s = fit
        ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, (containerW - PAGE_PADDING) / base))
        : scale
      const dpr = window.devicePixelRatio || 1
      const css = page.getViewport({ scale: s })
      canvas.width = Math.floor(css.width * dpr)
      canvas.height = Math.floor(css.height * dpr)
      setDims({ w: css.width, h: css.height, base })
      task = page.render({ canvas, viewport: page.getViewport({ scale: s * dpr }) })
      try {
        await task.promise
      } catch {
        /* render cancelado al cambiar de página o zoom */
      }
    })()
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [pdf, pageNum, fit, scale, containerW])

  // ── Persistencia de anotaciones ──────────────────────────────────────────
  const flush = useCallback(() => {
    if (!dirty.current) return
    dirty.current = false
    setStatus('saving')
    saveAnnotations(doc.id, annRef.current)
      .then(() => setStatus(dirty.current ? 'saving' : 'saved'))
      .catch(() => setStatus('error'))
  }, [doc.id])

  useEffect(() => {
    annRef.current = ann
    if (!loaded || !dirty.current) return
    const t = setTimeout(flush, 350)
    return () => clearTimeout(t)
  }, [ann, loaded, flush])

  // Guardar al cerrar el visor, cambiar de documento, minimizar o cerrar la ventana
  useEffect(() => {
    // Al cerrar la ventana el guardado debe ser síncrono para no perder garabatos
    const flushSync = (): void => {
      if (!dirty.current) return
      dirty.current = false
      saveAnnotationsSync(doc.id, annRef.current)
    }
    const onHide = (): void => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flushSync)
    window.addEventListener('beforeunload', flushSync)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flushSync)
      window.removeEventListener('beforeunload', flushSync)
      flush()
    }
  }, [flush, doc.id])

  const items = ann[pageNum] ?? []
  const update = (updater: (prev: PdfAnnotation[]) => PdfAnnotation[]): void => {
    dirty.current = true
    setStatus('saving')
    setAnn((a) => ({ ...a, [pageNum]: updater(a[pageNum] ?? []) }))
  }

  const undo = (): void => update((prev) => prev.slice(0, -1))
  const clearPage = (): void => {
    if (items.length && confirm(`¿Borrar las ${items.length} anotaciones de la página ${pageNum}?`))
      update(() => [])
  }

  // ── Navegación y zoom ────────────────────────────────────────────────────
  const total = pdf?.numPages ?? 0
  const pendingEnd = useRef(false)
  const goTo = useCallback(
    (n: number, toEnd = false): void => {
      pendingEnd.current = toEnd
      setPageNum(Math.min(Math.max(1, n), Math.max(1, total)))
      if (!toEnd) scrollRef.current?.scrollTo({ top: 0 })
    },
    [total]
  )
  // Al retroceder por scroll, se aparece al final de la página anterior
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (pendingEnd.current && el) el.scrollTop = el.scrollHeight
    pendingEnd.current = false
  }, [pageNum, dims.h])
  const current = dims.base ? dims.w / dims.base : scale
  const zoom = useCallback(
    (d: number): void => {
      setFit(false)
      setScale(Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round((current + d) * 100) / 100)))
    },
    [current]
  )

  // Flechas ← → para pasar de página, siempre que no se esté escribiendo
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'ArrowRight') goTo(pageNum + 1)
      else if (e.key === 'ArrowLeft') goTo(pageNum - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goTo, pageNum])

  // Rueda: Ctrl = zoom; al llegar al final/inicio de la página, salta a la siguiente/anterior
  const edgeAcc = useRef(0)
  const lastJump = useRef(0)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      if (e.ctrlKey) {
        e.preventDefault()
        zoom(e.deltaY < 0 ? 0.1 : -0.1)
        return
      }
      if (!pdf || e.deltaY === 0) return
      const down = e.deltaY > 0
      const atEdge = down
        ? el.scrollTop + el.clientHeight >= el.scrollHeight - 2
        : el.scrollTop <= 0
      const hasNext = down ? pageNum < total : pageNum > 1
      if (!atEdge || !hasNext) {
        edgeAcc.current = 0
        return
      }
      // Evita saltos en cadena por la inercia del trackpad
      if (Date.now() - lastJump.current < 450) return
      edgeAcc.current += Math.abs(e.deltaY)
      if (edgeAcc.current < 60) return
      edgeAcc.current = 0
      lastJump.current = Date.now()
      if (down) goTo(pageNum + 1)
      else goTo(pageNum - 1, true)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoom, goTo, pageNum, total, pdf])

  // Fotos: Ctrl + V, clic derecho → pegar, o botón «Subir imagen». Se pegan en la página actual.
  const updateRef = useRef(update)
  const dimsRef = useRef(dims)
  useEffect(() => {
    updateRef.current = update
    dimsRef.current = dims
  })
  const [notice, setNotice] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 2800)
    return () => clearTimeout(t)
  }, [notice])

  const insertImage = useCallback(async (source: Blob | string): Promise<void> => {
    const img = await readImage(source)
    if (!img) {
      setNotice('No se pudo leer la imagen')
      return
    }
    const d = dimsRef.current
    const el = scrollRef.current
    const w = Math.min(0.5, (img.width / (d.base || 1)) * 0.9 || 0.4)
    const top = el ? Math.max(0, el.scrollTop - 24) / (d.h || 1) : 0
    const item: PdfImage = {
      id: crypto.randomUUID(),
      kind: 'image',
      x: 0.08,
      y: Math.min(top + 0.04, 0.7),
      w,
      ratio: img.height / img.width,
      src: img.src
    }
    updateRef.current((prev) => [...prev, item])
    setTool('none')
  }, [])

  const pasteImage = useCallback(async (): Promise<void> => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'))
        if (type) {
          await insertImage(await item.getType(type))
          return
        }
      }
      setNotice('No hay ninguna imagen en el portapapeles')
    } catch {
      setNotice('No se pudo leer el portapapeles')
    }
  }, [insertImage])

  useEffect(() => {
    if (!pdf) return
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'v') return
      if (isTyping(e.target)) return
      e.preventDefault()
      void pasteImage()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pdf, pasteImage])

  // Zoom escrito a mano: enteros de 1 a MAX_SCALE*100; cualquier otro valor se descarta
  const [zoomDraft, setZoomDraft] = useState<string | null>(null)
  const commitZoom = (): void => {
    const raw = zoomDraft
    setZoomDraft(null)
    if (raw === null || !/^\d{1,4}$/.test(raw)) return
    const n = Number(raw)
    if (n < 1 || n > MAX_SCALE * 100) return
    setFit(false)
    setScale(n / 100)
  }

  const size = tool === 'highlighter' ? SIZES[sizeIdx] * 4 : SIZES[sizeIdx]
  const btn = (active: boolean): string =>
    `flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs transition ${
      active ? 'bg-accent text-bg' : 'bg-surface text-muted hover:text-ink'
    }`

  return (
    <div className="flex h-full min-w-0 flex-col">
      {/* Barra superior: documento, páginas, zoom, modo lectura */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line/60 px-3 py-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          title={sidebarOpen ? 'Ocultar documentos' : 'Mostrar documentos'}
          aria-label={sidebarOpen ? 'Ocultar documentos' : 'Mostrar documentos'}
          className={btn(false)}
        >
          {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
        </button>
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold" title={doc.name}>
          {doc.name}
        </h3>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => goTo(pageNum - 1)}
            disabled={pageNum <= 1}
            aria-label="Página anterior"
            className={`${btn(false)} disabled:opacity-40`}
          >
            <ChevronLeft size={15} />
          </button>
          <span className="flex items-center gap-1 text-xs text-muted">
            <input
              type="number"
              min={1}
              max={total || 1}
              value={pageNum}
              onChange={(e) => e.target.value && goTo(Number(e.target.value))}
              aria-label="Número de página"
              className="w-12 rounded-lg border border-line bg-surface-strong px-1 py-1 text-center text-xs text-ink outline-none focus:border-accent"
            />
            / {total || '–'}
          </span>
          <button
            type="button"
            onClick={() => goTo(pageNum + 1)}
            disabled={pageNum >= total}
            aria-label="Página siguiente"
            className={`${btn(false)} disabled:opacity-40`}
          >
            <ChevronRight size={15} />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => zoom(-0.15)}
            disabled={current <= MIN_SCALE}
            aria-label="Alejar"
            className={`${btn(false)} disabled:opacity-40`}
          >
            <ZoomOut size={15} />
          </button>
          <span className="flex items-center text-xs text-muted">
            <input
              type="text"
              inputMode="numeric"
              value={zoomDraft ?? String(Math.round(current * 100))}
              onFocus={(e) => {
                setZoomDraft(String(Math.round(current * 100)))
                e.currentTarget.select()
              }}
              onChange={(e) => setZoomDraft(e.target.value.trim())}
              onBlur={commitZoom}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') e.currentTarget.blur()
                else if (e.key === 'Escape') {
                  setZoomDraft(null)
                  e.currentTarget.blur()
                }
              }}
              aria-label="Porcentaje de zoom"
              title="Escribe un zoom y pulsa Intro"
              className="w-12 rounded-md border border-transparent bg-transparent px-0.5 py-0.5 text-right text-xs text-ink outline-none hover:border-line focus:border-accent"
            />
            %
          </span>
          <button
            type="button"
            onClick={() => zoom(0.15)}
            disabled={current >= MAX_SCALE}
            aria-label="Acercar"
            className={`${btn(false)} disabled:opacity-40`}
          >
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            onClick={() => setFit(true)}
            title="Ajustar al ancho"
            aria-label="Ajustar al ancho"
            aria-pressed={fit}
            className={btn(fit)}
          >
            <MoveHorizontal size={15} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            // Al entrar en pantalla completa: zoom 100% fijo, no ajuste al ancho
            if (!expanded) {
              setFit(false)
              setScale(1)
            }
            onToggleExpanded()
          }}
          title={expanded ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa'}
          aria-label={expanded ? 'Salir de pantalla completa' : 'Pantalla completa'}
          className={btn(expanded)}
        >
          {expanded ? <Minimize size={15} /> : <Maximize size={15} />}
        </button>

        {/* Toggle Ver / Editar: muestra el modo al que irás al pulsar */}
        <span className="mx-1 h-5 w-px bg-line" />
        <button
          type="button"
          onClick={() => setViewMode((m) => (m === 'edit' ? 'view' : 'edit'))}
          title={viewMode === 'edit' ? 'Cambiar a modo lectura (oculta herramientas)' : 'Cambiar a modo edición'}
          aria-label={viewMode === 'edit' ? 'Cambiar a modo lectura' : 'Cambiar a modo edición'}
          className={btn(viewMode === 'view')}
        >
          {viewMode === 'edit' ? <Eye size={15} /> : <Pencil size={15} />}
          <span className="ml-1 hidden sm:inline">{viewMode === 'edit' ? 'Ver' : 'Editar'}</span>
        </button>
      </div>

      {/* Herramientas de anotación — solo en modo edición */}
      {viewMode === 'edit' && (
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line/60 px-3 py-1.5">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTool(t.id)}
            title={t.label}
            aria-label={t.label}
            aria-pressed={tool === t.id}
            className={btn(tool === t.id)}
          >
            {t.icon}
          </button>
        ))}

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={!pdf}
          title="Subir imagen a la página actual (también Ctrl+V o clic derecho → pegar)"
          className={`${btn(false)} disabled:opacity-40`}
        >
          <ImagePlus size={15} /> Subir imagen
        </button>

        <span className="mx-1 h-5 w-px bg-line" />

        <div className="flex gap-1.5" role="group" aria-label="Color">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Color ${c}`}
              style={{ background: c }}
              className={`h-5 w-5 rounded-full transition hover:scale-110 ${
                color === c ? 'ring-2 ring-accent-strong ring-offset-1 ring-offset-transparent' : ''
              }`}
            />
          ))}
        </div>

        <span className="mx-1 h-5 w-px bg-line" />

        <div className="flex items-center gap-1" role="group" aria-label="Grosor">
          {SIZES.map((s, i) => (
            <button
              key={s}
              type="button"
              onClick={() => setSizeIdx(i)}
              title={`Grosor / tamaño ${i + 1}`}
              aria-label={`Grosor ${i + 1}`}
              className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                sizeIdx === i ? 'bg-accent-soft' : 'hover:bg-accent-soft/50'
              }`}
            >
              <span
                className="rounded-full bg-ink"
                style={{ width: 4 + i * 4, height: 4 + i * 4 }}
              />
            </button>
          ))}
        </div>

        <span className="ml-auto flex items-center gap-1">
          <span
            className="mr-1 flex items-center gap-1 text-[11px] text-muted"
            role="status"
            aria-live="polite"
          >
            {notice && <span className="text-accent-strong">{notice}</span>}
            {status === 'saving' && 'Guardando…'}
            {status === 'saved' && (
              <>
                <Check size={12} /> Guardado
              </>
            )}
            {status === 'error' && <span className="text-red-400">Error al guardar</span>}
          </span>
          <button
            type="button"
            onClick={undo}
            disabled={!items.length}
            className={`${btn(false)} disabled:opacity-40`}
          >
            <Undo2 size={15} /> Deshacer
          </button>
          <button
            type="button"
            onClick={clearPage}
            disabled={!items.length}
            className={`${btn(false)} disabled:opacity-40`}
          >
            <Eraser size={15} /> Borrar página
          </button>
        </span>
      </div>
      )}

      {/* Zona de lectura: fondo neutro de baja fatiga visual */}
      <div
        ref={scrollRef}
        onContextMenu={(e) => {
          if (!pdf) return
          e.preventDefault()
          setMenu({ x: e.clientX, y: e.clientY })
        }}
        className="reader-bg min-h-0 flex-1 overflow-auto p-3 sm:p-6"
      >
        {error ? (
          <p className="mx-auto mt-10 max-w-sm rounded-xl border border-dashed border-line p-6 text-center text-sm whitespace-pre-line break-all text-muted">
            {error}
          </p>
        ) : !pdf ? (
          <p className="mt-10 text-center text-sm text-muted">Abriendo documento…</p>
        ) : (
          <div
            className="relative mx-auto bg-white shadow-xl ring-1 ring-black/10"
            style={{ width: dims.w, height: dims.h }}
          >
            <canvas ref={canvasRef} style={{ width: dims.w, height: dims.h }} />
            <AnnotationLayer
              width={dims.w}
              height={dims.h}
              items={items}
              tool={viewMode === 'view' ? 'none' : tool}
              color={color}
              size={size}
              baseWidth={dims.base}
              onChange={viewMode === 'view' ? () => {} : update}
              readOnly={viewMode === 'view'}
            />
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void insertImage(f)
        }}
      />

      {/* Menú contextual: clic derecho → pegar imagen */}
      {menu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault()
              setMenu(null)
            }}
          />
          <div
            role="menu"
            style={{
              left: Math.min(menu.x, window.innerWidth - 190),
              top: Math.min(menu.y, window.innerHeight - 90)
            }}
            className="fixed z-50 w-44 overflow-hidden rounded-xl border border-line bg-surface-strong py-1 shadow-xl"
          >
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                setMenu(null)
                void pasteImage()
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-accent-soft"
            >
              <ClipboardPaste size={13} /> Pegar imagen
            </button>
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                setMenu(null)
                fileInputRef.current?.click()
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-accent-soft"
            >
              <ImagePlus size={13} /> Subir imagen…
            </button>
          </div>
        </>
      )}
    </div>
  )
}
