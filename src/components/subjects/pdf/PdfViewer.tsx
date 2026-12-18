import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eraser,
  Eye,
  FilePlus,
  Highlighter,
  ListChecks,
  Maximize,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  Pen,
  Pencil,
  Redo2,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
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
  PdfHighlight,
  PdfImage
} from '../../../shared/types'
import { pdfjs } from '../../../lib/pdfjs'
import {
  getDocData,
  loadAnnotations,
  saveAnnotations,
  saveAnnotationsSync
} from '../../../lib/pdfStore'
import AnnotationLayer, { type AnnotationTool } from './AnnotationLayer'
import { PDF_COLORS, extractHighlightFromSelection } from './highlightGeometry'
import { useConfirm } from '../../ui/ConfirmProvider'

const SIZES = [2, 4, 6]
const MIN_SCALE = 0.01
const MAX_SCALE = 4
const PAGE_PADDING = 56

const TOOLS: { id: AnnotationTool; label: string; icon: React.ReactNode }[] = [
  {
    id: 'none',
    label: 'Leer / mover notas (también permite seleccionar y copiar texto)',
    icon: <MousePointer2 size={15} />
  },
  { id: 'pen', label: 'Lápiz (dibujo libre)', icon: <Pen size={15} /> },
  {
    id: 'highlighter',
    label: 'Subrayar texto (selecciona el texto que quieras subrayar)',
    icon: <Highlighter size={15} />
  },
  {
    id: 'eraser',
    label: 'Borrador (arrastra sobre trazos o subrayados)',
    icon: <Eraser size={15} />
  },
  { id: 'text', label: 'Texto: clic en la página y escribe', icon: <Type size={15} /> }
]

const BLANK_PAGES_KEY = 0
const EMPTY_ITEMS: PdfAnnotation[] = []
const pageStorageKey = (docId: string): string => `study-center:pdf-page:${docId}`

type PageSpec = { kind: 'pdf'; pdfPage: number } | { kind: 'blank'; id: string }

interface DocState {
  pages: PageSpec[]
  ann: Record<string, PdfAnnotation[]>
}

function buildInitialState(numPages: number, rawAnn: PdfAnnotations): DocState {
  const raw = rawAnn as Record<string, unknown>
  const savedPages = raw[String(BLANK_PAGES_KEY)]
  let pages: PageSpec[]
  if (Array.isArray(savedPages) && savedPages.length > 0) {
    pages = savedPages as PageSpec[]
  } else {
    pages = Array.from({ length: numPages }, (_, i) => ({ kind: 'pdf', pdfPage: i + 1 }))
  }
  const ann: Record<string, PdfAnnotation[]> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (k !== String(BLANK_PAGES_KEY) && Array.isArray(v)) {
      ann[k] = v as PdfAnnotation[]
    }
  }
  return { pages, ann }
}

function serializeState(state: DocState): PdfAnnotations {
  const out: Record<string, unknown> = { ...state.ann }
  const hasBlanks = state.pages.some((p) => p.kind === 'blank')
  if (hasBlanks) {
    out[String(BLANK_PAGES_KEY)] = state.pages
  }
  return out as unknown as PdfAnnotations
}

const pageKeyOf = (p: PageSpec): string => (p.kind === 'pdf' ? String(p.pdfPage) : p.id)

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

interface PageItemProps {
  pageKey: string
  pageIndex: number
  spec: PageSpec
  pdf: PDFDocumentProxy
  scrollRootRef: React.RefObject<HTMLDivElement | null>
  defaultSize: { w: number; h: number }
  renderScale: number
  items: PdfAnnotation[]
  tool: AnnotationTool
  color: string
  size: number
  readOnly: boolean
  onUpdateForKey: (
    key: string,
    updater: (prev: PdfAnnotation[]) => PdfAnnotation[],
    opts?: { transient?: boolean }
  ) => void
  onRegisterRef: (index: number, el: HTMLDivElement | null) => void
  onRegisterTextLayer: (key: string, el: HTMLDivElement | null) => void
}

/**
 * Una página individual dentro del scroll continuo (como en Chrome PDF Viewer).
 * Renderiza el canvas bajo demanda cuando está cerca del viewport y está memoizada
 * para que dibujar/borrar en una página no repinte el resto del documento.
 */
const PdfPageItem = memo(function PdfPageItem({
  pageKey,
  pageIndex,
  spec,
  pdf,
  scrollRootRef,
  defaultSize,
  renderScale,
  items,
  tool,
  color,
  size,
  readOnly,
  onUpdateForKey,
  onRegisterRef,
  onRegisterTextLayer
}: PageItemProps): React.JSX.Element {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textLayerRef = useRef<HTMLDivElement | null>(null)
  const textLayerInstRef = useRef<InstanceType<typeof pdfjs.TextLayer> | null>(null)
  const textContentCacheRef = useRef<{
    pdfPage: number
    content: Awaited<ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['getTextContent']>>
    hasText: boolean
  } | null>(null)
  const renderScaleRef = useRef(renderScale)
  useEffect(() => {
    renderScaleRef.current = renderScale
  })
  const [measuredSize, setMeasuredSize] = useState<{ w: number; h: number } | null>(null)
  const [near, setNear] = useState(() => pageIndex < 3)

  const baseSize = spec.kind === 'blank' ? defaultSize : (measuredSize ?? defaultSize)

  // Observar si la página está cerca del área visible para no saturar con documentos muy largos
  useEffect(() => {
    const el = wrapRef.current
    const scrollRoot = scrollRootRef.current
    if (!el || !scrollRoot) return
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setNear(entry.isIntersecting)
        }
      },
      { root: scrollRoot, rootMargin: '1200px 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [scrollRootRef])

  const cssW = Math.max(1, baseSize.w * renderScale)
  const cssH = Math.max(1, baseSize.h * renderScale)

  // Capa de texto real de PDF.js (solo cuando la página es visible y no es página en blanco)
  useEffect(() => {
    const tlEl = textLayerRef.current
    if (!near || spec.kind !== 'pdf' || !tlEl) return
    let cancelled = false
    let activePage: Awaited<ReturnType<PDFDocumentProxy['getPage']>> | null = null
    let tl: InstanceType<typeof pdfjs.TextLayer> | null = null

    ;(async () => {
      const targetPageNum = Math.min(Math.max(1, spec.pdfPage), pdf.numPages)
      const page = await pdf.getPage(targetPageNum)
      activePage = page
      if (cancelled) {
        page.cleanup()
        return
      }
      let cached = textContentCacheRef.current
      if (!cached || cached.pdfPage !== targetPageNum) {
        const content = await page.getTextContent()
        if (cancelled) {
          page.cleanup()
          return
        }
        const hasText = content.items.some(
          (it) => 'str' in it && typeof it.str === 'string' && it.str.trim().length > 0
        )
        cached = { pdfPage: targetPageNum, content, hasText }
        textContentCacheRef.current = cached
      }

      tlEl.replaceChildren()
      tlEl.dataset.hasText = cached.hasText ? '1' : '0'
      const initialScale = renderScaleRef.current
      const viewport = page.getViewport({ scale: initialScale })
      tl = new pdfjs.TextLayer({
        textContentSource: cached.content,
        container: tlEl,
        viewport
      })
      textLayerInstRef.current = tl
      try {
        await tl.render()
      } catch {
        return
      }
      if (cancelled) return
      const endOfContent = document.createElement('div')
      endOfContent.className = 'endOfContent'
      tlEl.append(endOfContent)
      if (renderScaleRef.current !== initialScale) {
        tl.update({ viewport: page.getViewport({ scale: renderScaleRef.current }) })
      }
    })()

    return () => {
      cancelled = true
      tl?.cancel()
      if (textLayerInstRef.current === tl) textLayerInstRef.current = null
      tlEl.replaceChildren()
      activePage?.cleanup()
    }
  }, [near, pdf, spec])

  // Reajusta la capa de texto al hacer zoom sin volver a extraer el contenido del PDF
  useEffect(() => {
    const tl = textLayerInstRef.current
    if (!near || spec.kind !== 'pdf' || !tl) return
    let cancelled = false
    void pdf.getPage(Math.min(Math.max(1, spec.pdfPage), pdf.numPages)).then((page) => {
      if (!cancelled && textLayerInstRef.current === tl) {
        tl.update({ viewport: page.getViewport({ scale: renderScale }) })
      }
    })
    return () => {
      cancelled = true
    }
  }, [renderScale, near, pdf, spec])

  useEffect(() => {
    if (!near) return
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    let task: RenderTask | undefined
    let activePage: Awaited<ReturnType<PDFDocumentProxy['getPage']>> | null = null

    ;(async () => {
      const dpr = window.devicePixelRatio || 1
      if (spec.kind === 'blank') {
        const w = defaultSize.w * renderScale
        const h = defaultSize.h * renderScale
        canvas.width = Math.floor(w * dpr)
        canvas.height = Math.floor(h * dpr)
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
        }
        return
      }
      const page = await pdf.getPage(Math.min(Math.max(1, spec.pdfPage), pdf.numPages))
      activePage = page
      if (cancelled) {
        page.cleanup()
        return
      }
      const vp1 = page.getViewport({ scale: 1 })
      if (vp1.width !== baseSize.w || vp1.height !== baseSize.h) {
        setMeasuredSize({ w: vp1.width, h: vp1.height })
      }
      const css = page.getViewport({ scale: renderScale })
      canvas.width = Math.floor(css.width * dpr)
      canvas.height = Math.floor(css.height * dpr)
      task = page.render({ canvas, viewport: page.getViewport({ scale: renderScale * dpr }) })
      try {
        await task.promise
      } catch {
        /* render cancelado al cambiar zoom */
      }
    })()

    return () => {
      cancelled = true
      task?.cancel()
      activePage?.cleanup()
      canvas.width = 0
      canvas.height = 0
    }
  }, [near, pdf, spec, renderScale, defaultSize.w, defaultSize.h, baseSize.w, baseSize.h])

  const handleChange = useCallback(
    (updater: (prev: PdfAnnotation[]) => PdfAnnotation[], opts?: { transient?: boolean }) => {
      if (readOnly) return
      onUpdateForKey(pageKey, updater, opts)
    },
    [readOnly, onUpdateForKey, pageKey]
  )

  const textLayerInteractive =
    spec.kind === 'pdf' && (tool === 'highlighter' || tool === 'none' || readOnly)

  return (
    <div
      ref={(el) => {
        wrapRef.current = el
        onRegisterRef(pageIndex, el)
      }}
      data-page-blank={spec.kind === 'blank' ? '1' : undefined}
      className="relative mx-auto shrink-0 bg-white shadow-xl ring-1 ring-black/10"
      style={{ width: cssW, height: cssH }}
    >
      {near && (
        <>
          <canvas ref={canvasRef} style={{ width: cssW, height: cssH }} className="block" />
          {spec.kind === 'pdf' && (
            <div
              ref={(el) => {
                textLayerRef.current = el
                onRegisterTextLayer(pageKey, el)
              }}
              style={
                {
                  '--total-scale-factor': renderScale,
                  '--scale-round-x': '1px',
                  '--scale-round-y': '1px',
                  '--hl-selection':
                    tool === 'highlighter' && !readOnly ? `${color}55` : 'rgba(0, 120, 255, 0.25)',
                  pointerEvents: textLayerInteractive ? 'auto' : 'none',
                  userSelect: textLayerInteractive ? 'text' : 'none'
                } as React.CSSProperties
              }
              className={`textLayer ${tool === 'highlighter' && !readOnly ? 'z-[5]' : 'z-[2]'}`}
            />
          )}
          <AnnotationLayer
            width={cssW}
            height={cssH}
            items={items}
            tool={tool}
            color={color}
            size={size}
            baseWidth={baseSize.w}
            textLayerRef={textLayerRef}
            onChange={handleChange}
            readOnly={readOnly}
          />
        </>
      )}
    </div>
  )
})

interface Props {
  doc: PdfDocMeta
  /** Lista de documentos de la asignatura para cambiar rápido sin salir del modo grande */
  docs?: PdfDocMeta[]
  onSelectDoc?: (id: string) => void
  /** Se llama con el nº de páginas cuando aún no estaba guardado */
  onPages: (pages: number) => void
  sidebarOpen: boolean
  onToggleSidebar: () => void
  expanded: boolean
  onToggleExpanded: () => void
  /** Permite reubicar el archivo en disco si se movió o renombró sin perder sus anotaciones */
  onRelocate?: () => void
  /** En móvil, botón claro para volver a la lista de PDFs */
  onBackToList?: () => void
  /** Estado y toggle del panel de Apuntes/Temario para accesos rápidos en móvil */
  companion?: 'notes' | 'topics' | null
  onToggleCompanion?: (tab: 'notes' | 'topics') => void
}

const zoomStorageKey = (docId: string): string => `study-center:pdf-zoom:${docId}`

/** Visor PDF.js continuo: scroll libre entre páginas con separación visual, zoom y anotaciones. */
export default function PdfViewer({
  doc,
  docs,
  onSelectDoc,
  onPages,
  sidebarOpen,
  onToggleSidebar,
  expanded,
  onToggleExpanded,
  onRelocate,
  onBackToList,
  companion,
  onToggleCompanion
}: Props): React.JSX.Element {
  const askConfirm = useConfirm()
  const scrollRef = useRef<HTMLDivElement>(null)
  const pageRefs = useRef<(HTMLDivElement | null)[]>([])
  const isProgrammaticScroll = useRef(false)
  const programmaticTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scrollRafRef = useRef<number | null>(null)
  const pendingScrollRatio = useRef<number | null>(null)

  const textLayerRefs = useRef<Map<string, HTMLDivElement | null>>(new Map())
  const registerPageRef = useCallback((idx: number, el: HTMLDivElement | null): void => {
    pageRefs.current[idx] = el
  }, [])
  const registerTextLayer = useCallback((key: string, el: HTMLDivElement | null): void => {
    if (el) textLayerRefs.current.set(key, el)
    else textLayerRefs.current.delete(key)
  }, [])

  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [defaultSize, setDefaultSize] = useState({ w: 595, h: 842 })
  const [error, setError] = useState<string | null>(null)
  const [pageNum, setPageNum] = useState(1)
  const [fit, setFit] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(zoomStorageKey(doc.id))
      if (raw) {
        const parsed = JSON.parse(raw) as { fit?: boolean }
        if (typeof parsed.fit === 'boolean') return parsed.fit
      }
    } catch {
      /* ignore */
    }
    return true
  })
  const [scale, setScale] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(zoomStorageKey(doc.id))
      if (raw) {
        const parsed = JSON.parse(raw) as { scale?: number }
        if (
          typeof parsed.scale === 'number' &&
          parsed.scale >= MIN_SCALE &&
          parsed.scale <= MAX_SCALE
        ) {
          return parsed.scale
        }
      }
    } catch {
      /* ignore */
    }
    return 1.25
  })
  const [containerW, setContainerW] = useState(0)

  const [viewMode, setViewMode] = useState<'view' | 'edit'>(() => {
    try {
      const raw = localStorage.getItem(zoomStorageKey(doc.id))
      if (raw) {
        const parsed = JSON.parse(raw) as { viewMode?: 'view' | 'edit' }
        if (parsed.viewMode === 'view' || parsed.viewMode === 'edit') return parsed.viewMode
      }
    } catch {
      /* ignore */
    }
    return typeof window !== 'undefined' && window.innerWidth < 768 ? 'view' : 'edit'
  })
  const [tool, setTool] = useState<AnnotationTool>('none')
  const [color, setColor] = useState(PDF_COLORS[4])
  const [sizeIdx, setSizeIdx] = useState(1)

  const [docState, setDocState] = useState<DocState>({ pages: [], ann: {} })
  const [past, setPast] = useState<DocState[]>([])
  const [future, setFuture] = useState<DocState[]>([])
  const baseStateRef = useRef<DocState | null>(null)
  const docStateRef = useRef<DocState>(docState)

  const [loaded, setLoaded] = useState(false)
  const [status, setStatus] = useState<SaveStatus>('idle')
  const dirty = useRef(false)
  const isTransientRef = useRef(false)
  const onPagesRef = useRef(onPages)
  const docRef = useRef(doc)
  useEffect(() => {
    docStateRef.current = docState
    onPagesRef.current = onPages
    docRef.current = doc
  })

  // Cargar el PDF y sus anotaciones
  useEffect(() => {
    let cancelled = false
    let task: PDFDocumentLoadingTask | null = null
    let loadedDoc: PDFDocumentProxy | null = null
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
              ? `No se encontró el archivo en:\n${docPath}\n¿Se movió o se cambió de nombre?`
              : 'No se encontró el archivo en el almacenamiento local.'
          )
        if (!cancelled) setError(null)
        // pdf.js transfiere (vacía) el ArrayBuffer subyacente
        const data =
          raw.byteOffset === 0 && raw.byteLength === raw.buffer.byteLength
            ? raw
            : new Uint8Array(raw)
        task = pdfjs.getDocument({ data })
        const loadedPdf = await task.promise
        loadedDoc = loadedPdf
        if (cancelled) {
          void loadedPdf.cleanup()
          return
        }
        const firstPage = await loadedPdf.getPage(1)
        if (cancelled) {
          firstPage.cleanup()
          void loadedPdf.cleanup()
          return
        }
        const vp1 = firstPage.getViewport({ scale: 1 })
        firstPage.cleanup()
        setDefaultSize({ w: vp1.width, h: vp1.height })

        const initial = buildInitialState(loadedPdf.numPages, saved)
        docStateRef.current = initial
        setDocState(initial)
        setPast([])
        setFuture([])
        baseStateRef.current = null
        setLoaded(true)
        setPdf(loadedPdf)
        let startPage = 1
        try {
          const savedNum = Number(localStorage.getItem(pageStorageKey(doc.id)))
          if (Number.isFinite(savedNum) && savedNum >= 1 && savedNum <= initial.pages.length) {
            startPage = Math.round(savedNum)
          }
        } catch {
          /* ignore */
        }
        setPageNum(startPage)
        onPagesRef.current(initial.pages.length)
        if (startPage > 1) {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              const container = scrollRef.current
              const pageEl = pageRefs.current[startPage - 1]
              if (container && pageEl) {
                isProgrammaticScroll.current = true
                container.scrollTo({ top: Math.max(0, pageEl.offsetTop - 16), behavior: 'instant' })
                setTimeout(() => {
                  isProgrammaticScroll.current = false
                }, 120)
              }
            })
          })
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'No se pudo abrir el PDF.')
      }
    })()
    return () => {
      cancelled = true
      void loadedDoc?.cleanup()
      void task?.destroy()
    }
  }, [doc.id, doc.path])

  // Ancho disponible (cambia al plegar/desplegar la barra lateral o al maximizar)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setContainerW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Escala efectiva de renderizado (en móvil usamos menos margen lateral para aprovechar la pantalla)
  const pagePadding = containerW < 640 ? 12 : PAGE_PADDING
  const current =
    fit && containerW > 0
      ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, (containerW - pagePadding) / defaultSize.w))
      : scale
  const dims = {
    w: defaultSize.w * current,
    h: defaultSize.h * current,
    base: defaultSize.w
  }

  // Recordar la página actual de lectura para retomarla al volver a abrir este PDF
  useEffect(() => {
    if (!loaded || pageNum < 1) return
    try {
      localStorage.setItem(pageStorageKey(doc.id), String(pageNum))
    } catch {
      /* ignore */
    }
  }, [doc.id, pageNum, loaded])

  // Recordar zoom y modo (Ver/Editar) por documento
  useEffect(() => {
    try {
      localStorage.setItem(zoomStorageKey(doc.id), JSON.stringify({ fit, scale, viewMode }))
    } catch {
      /* ignore */
    }
  }, [doc.id, fit, scale, viewMode])

  // Mantener la posición relativa de lectura al hacer zoom
  const captureScrollRatio = useCallback((): void => {
    const el = scrollRef.current
    if (!el || el.scrollHeight <= 0) return
    pendingScrollRatio.current =
      (el.scrollTop + el.clientHeight * 0.35) / Math.max(1, el.scrollHeight)
  }, [])

  useLayoutEffect(() => {
    const ratio = pendingScrollRatio.current
    if (ratio === null) return
    pendingScrollRatio.current = null
    const el = scrollRef.current
    if (!el) return
    el.scrollTop = Math.max(0, ratio * el.scrollHeight - el.clientHeight * 0.35)
  }, [current])
  const flush = useCallback(() => {
    if (!dirty.current) return
    dirty.current = false
    setStatus('saving')
    saveAnnotations(doc.id, serializeState(docStateRef.current))
      .then(() => setStatus(dirty.current ? 'saving' : 'saved'))
      .catch(() => setStatus('error'))
  }, [doc.id])

  useEffect(() => {
    if (!loaded) return
    onPagesRef.current(docState.pages.length)
  }, [docState.pages.length, loaded])

  useEffect(() => {
    if (!loaded || !dirty.current || isTransientRef.current) return
    const t = setTimeout(flush, 350)
    return () => clearTimeout(t)
  }, [docState, loaded, flush])

  // Guardar al cerrar el visor, cambiar de documento, minimizar o cerrar la ventana
  useEffect(() => {
    // Al cerrar la ventana el guardado debe ser síncrono para no perder garabatos
    const flushSync = (): void => {
      if (!dirty.current) return
      dirty.current = false
      saveAnnotationsSync(doc.id, serializeState(docStateRef.current))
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

  const currentSpec = docState.pages[pageNum - 1]
  const currentKey = currentSpec ? pageKeyOf(currentSpec) : String(pageNum)
  const items = docState.ann[currentKey] ?? []

  const applyDocState = useCallback(
    (updater: (prev: DocState) => DocState, opts?: { transient?: boolean }): void => {
      dirty.current = true
      isTransientRef.current = Boolean(opts?.transient)
      setStatus((cur) => (cur === 'saving' ? cur : 'saving'))
      const prev = docStateRef.current
      const next = updater(prev)
      if (opts?.transient) {
        if (!baseStateRef.current) {
          baseStateRef.current = prev
        }
        docStateRef.current = next
        setDocState(next)
        return
      }
      const base = baseStateRef.current ?? prev
      baseStateRef.current = null
      if (base !== next) {
        setPast((p) => [...p.slice(-49), base])
        setFuture([])
      }
      docStateRef.current = next
      setDocState(next)
    },
    []
  )

  const updateForKey = useCallback(
    (
      key: string,
      updater: (prev: PdfAnnotation[]) => PdfAnnotation[],
      opts?: { transient?: boolean }
    ): void => {
      applyDocState(
        (s) => ({
          ...s,
          ann: { ...s.ann, [key]: updater(s.ann[key] ?? []) }
        }),
        opts
      )
    },
    [applyDocState]
  )

  const update = useCallback(
    (updater: (prev: PdfAnnotation[]) => PdfAnnotation[], opts?: { transient?: boolean }): void => {
      updateForKey(currentKey, updater, opts)
    },
    [updateForKey, currentKey]
  )

  // ── Navegación continua y zoom ───────────────────────────────────────────
  const total = docState.pages.length || (pdf?.numPages ?? 0)

  const goTo = useCallback(
    (n: number): void => {
      const target = Math.min(Math.max(1, n), Math.max(1, total))
      setPageNum(target)
      const container = scrollRef.current
      const pageEl = pageRefs.current[target - 1]
      if (container && pageEl) {
        isProgrammaticScroll.current = true
        if (programmaticTimer.current) clearTimeout(programmaticTimer.current)
        container.scrollTo({
          top: Math.max(0, pageEl.offsetTop - 16),
          behavior: 'smooth'
        })
        programmaticTimer.current = setTimeout(() => {
          isProgrammaticScroll.current = false
        }, 450)
      }
    },
    [total]
  )

  // Detectar en qué página está el usuario al hacer scroll libremente (limitado a 1 cálculo por frame)
  const onScroll = useCallback((): void => {
    if (isProgrammaticScroll.current || scrollRafRef.current !== null) return
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null
      if (isProgrammaticScroll.current) return
      const container = scrollRef.current
      if (!container) return
      const viewCenter = container.scrollTop + container.clientHeight * 0.35
      let bestIdx = 0
      let bestDist = Infinity
      for (let i = 0; i < docState.pages.length; i++) {
        const el = pageRefs.current[i]
        if (!el) continue
        const top = el.offsetTop
        const bottom = top + el.offsetHeight
        if (viewCenter >= top && viewCenter <= bottom) {
          bestIdx = i
          break
        }
        const dist = Math.min(Math.abs(viewCenter - top), Math.abs(viewCenter - bottom))
        if (dist < bestDist) {
          bestDist = dist
          bestIdx = i
        }
      }
      setPageNum((prev) => (prev === bestIdx + 1 ? prev : bestIdx + 1))
    })
  }, [docState.pages.length])

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current)
    }
  }, [])

  const undo = useCallback((): void => {
    if (past.length === 0) return
    const previous = past[past.length - 1]
    const curState = docStateRef.current
    baseStateRef.current = null
    dirty.current = true
    setStatus('saving')
    setPast((p) => p.slice(0, -1))
    setFuture((f) => [curState, ...f])
    docStateRef.current = previous
    setDocState(previous)
    setPageNum((n) => Math.min(Math.max(1, n), Math.max(1, previous.pages.length)))
  }, [past])

  const redo = useCallback((): void => {
    if (future.length === 0) return
    const next = future[0]
    const curState = docStateRef.current
    baseStateRef.current = null
    dirty.current = true
    setStatus('saving')
    setFuture((f) => f.slice(1))
    setPast((p) => [...p.slice(-49), curState])
    docStateRef.current = next
    setDocState(next)
    setPageNum((n) => Math.min(Math.max(1, n), Math.max(1, next.pages.length)))
  }, [future])

  const addBlankPageBelow = (): void => {
    const newBlank: PageSpec = { kind: 'blank', id: `blank_${crypto.randomUUID()}` }
    const insertIdx = pageNum // 1-based pageNum es el índice justo debajo de la página actual
    applyDocState((s) => {
      const nextPages = [...s.pages]
      nextPages.splice(insertIdx, 0, newBlank)
      return { ...s, pages: nextPages }
    })
    setTimeout(() => {
      goTo(insertIdx + 1)
    }, 30)
  }

  const clearPage = async (): Promise<void> => {
    if (!items.length) return
    const ok = await askConfirm({
      title: `¿Borrar anotaciones de la página ${pageNum}?`,
      description: `Se borrarán las ${items.length} anotaciones de esta página (puedes deshacerlo con Ctrl+Z).`,
      confirmLabel: 'Borrar anotaciones'
    })
    if (ok) update(() => [])
  }

  const deleteBlankPage = async (): Promise<void> => {
    if (currentSpec?.kind !== 'blank') return
    const ok = await askConfirm({
      title: '¿Eliminar esta página en blanco?',
      description: items.length
        ? `También se eliminarán sus ${items.length} anotaciones.`
        : undefined,
      confirmLabel: 'Eliminar página'
    })
    if (!ok) return
    const nextPageNum = Math.max(1, Math.min(pageNum, docState.pages.length - 1))
    applyDocState((s) => {
      const nextPages = s.pages.filter((_, i) => i !== pageNum - 1)
      const nextAnn = { ...s.ann }
      delete nextAnn[currentKey]
      return { pages: nextPages, ann: nextAnn }
    })
    setTimeout(() => {
      goTo(nextPageNum)
    }, 30)
  }

  const zoom = useCallback(
    (d: number): void => {
      captureScrollRatio()
      setFit(false)
      setScale(Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round((current + d) * 100) / 100)))
    },
    [current, captureScrollRatio]
  )

  const handleToggleExpanded = useCallback((): void => {
    if (!expanded) {
      setFit(false)
      setScale(1)
    }
    onToggleExpanded()
  }, [expanded, onToggleExpanded])

  // Flechas ← →, Inicio / Fin para pasar de página y F para ampliar/salir del modo grande
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'ArrowRight') goTo(pageNum + 1)
      else if (e.key === 'ArrowLeft') goTo(pageNum - 1)
      else if (e.key === 'Home') {
        e.preventDefault()
        goTo(1)
      } else if (e.key === 'End') {
        e.preventDefault()
        goTo(total)
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault()
        handleToggleExpanded()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goTo, pageNum, total, handleToggleExpanded])

  // Rueda: Ctrl = zoom; sin Ctrl el scroll es nativo y continuo entre todas las páginas
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      if (e.ctrlKey) {
        e.preventDefault()
        zoom(e.deltaY < 0 ? 0.1 : -0.1)
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoom])

  // Fotos: Ctrl + V, clic derecho → pegar, o botón «Subir imagen». Se pegan en la página actual.
  const updateRef = useRef(update)
  const dimsRef = useRef(dims)
  const colorRef = useRef(color)
  const toolRef = useRef(tool)
  const viewModeRef = useRef(viewMode)
  useEffect(() => {
    updateRef.current = update
    dimsRef.current = dims
    colorRef.current = color
    toolRef.current = tool
    viewModeRef.current = viewMode
  })
  const [notice, setNotice] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; selectedText: string } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const hlDragRef = useRef<{ x: number; y: number; target: HTMLElement | null } | null>(null)
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 2800)
    return () => clearTimeout(t)
  }, [notice])

  const highlightCurrentSelection = useCallback((): boolean => {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed) return false
    const created: { key: string; hl: PdfHighlight }[] = []
    for (const spec of docStateRef.current.pages) {
      if (spec.kind !== 'pdf') continue
      const k = pageKeyOf(spec)
      const tlEl = textLayerRefs.current.get(k)
      if (!tlEl) continue
      const res = extractHighlightFromSelection(tlEl, sel)
      if (res) {
        created.push({
          key: k,
          hl: {
            id: crypto.randomUUID(),
            kind: 'highlight',
            color: colorRef.current,
            rects: res.rects,
            text: res.text
          }
        })
      }
    }
    if (created.length === 0) return false
    applyDocState((s) => {
      const nextAnn = { ...s.ann }
      for (const { key, hl } of created) {
        nextAnn[key] = [...(nextAnn[key] ?? []), hl]
      }
      return { ...s, ann: nextAnn }
    })
    sel.removeAllRanges()
    return true
  }, [applyDocState])

  // Subrayar automáticamente al soltar el ratón después de seleccionar texto
  useEffect(() => {
    const onMouseUp = (e: MouseEvent): void => {
      const dragInfo = hlDragRef.current
      if (!dragInfo) return
      hlDragRef.current = null
      for (const el of textLayerRefs.current.values()) {
        el?.classList.remove('selecting')
      }
      if (toolRef.current !== 'highlighter' || viewModeRef.current === 'view') return
      const ok = highlightCurrentSelection()
      if (!ok && Math.hypot(e.clientX - dragInfo.x, e.clientY - dragInfo.y) > 16) {
        const blankPage = dragInfo.target?.closest('[data-page-blank="1"]')
        const tl = dragInfo.target?.closest('.textLayer') as HTMLElement | null
        if (blankPage) {
          setNotice('Las páginas en blanco no tienen texto (usa el lápiz)')
        } else if (tl?.dataset.hasText === '0') {
          setNotice('Este PDF es una imagen sin texto seleccionable (usa el lápiz)')
        }
      }
    }
    window.addEventListener('mouseup', onMouseUp)
    return () => window.removeEventListener('mouseup', onMouseUp)
  }, [highlightCurrentSelection])

  useEffect(() => {
    if (!menu) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setMenu(null)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [menu])

  const insertImage = useCallback(
    async (source: Blob | string): Promise<void> => {
      const img = await readImage(source)
      if (!img) {
        setNotice('No se pudo leer la imagen')
        return
      }
      const d = dimsRef.current
      const el = scrollRef.current
      const pageEl = pageRefs.current[pageNum - 1]
      const w = Math.min(0.5, (img.width / (d.base || 1)) * 0.9 || 0.4)
      const offsetInPage = el && pageEl ? Math.max(0, el.scrollTop - pageEl.offsetTop) : 0
      const top = offsetInPage / (d.h || 1)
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
    },
    [pageNum]
  )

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
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      if (isTyping(e.target)) return
      const k = e.key.toLowerCase()
      if (k === 'v') {
        e.preventDefault()
        void pasteImage()
      } else if (k === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pdf, pasteImage, undo, redo])

  // Zoom escrito a mano: enteros de 1 a MAX_SCALE*100; cualquier otro valor se descarta
  const [zoomDraft, setZoomDraft] = useState<string | null>(null)
  const commitZoom = (): void => {
    const raw = zoomDraft
    setZoomDraft(null)
    if (raw === null || !/^\d{1,4}$/.test(raw)) return
    const n = Number(raw)
    if (n < 1 || n > MAX_SCALE * 100) return
    captureScrollRatio()
    setFit(false)
    setScale(n / 100)
  }

  // Número de página escrito a mano
  const [pageDraft, setPageDraft] = useState<string | null>(null)
  const commitPage = (): void => {
    const raw = pageDraft
    setPageDraft(null)
    if (raw === null || !/^\d+$/.test(raw)) return
    const n = Number(raw)
    if (n >= 1 && n <= Math.max(1, total)) {
      goTo(n)
    }
  }

  const size = SIZES[sizeIdx]
  const btn = (active: boolean): string =>
    `flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs transition ${
      active ? 'bg-accent text-bg' : 'bg-surface text-muted hover:text-ink'
    }`

  return (
    <div className="flex h-full min-w-0 flex-col">
      {/* Barra superior móvil: volver a lista + cambiar PDF + apuntes/temario + editar */}
      <div className="flex shrink-0 items-center gap-1.5 border-b border-line/60 bg-surface-strong/85 px-2 py-2 md:hidden">
        <button
          type="button"
          onClick={onBackToList ?? onToggleSidebar}
          aria-label="Volver a la lista de documentos"
          className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-surface px-2.5 text-xs font-semibold text-ink transition active:scale-95"
        >
          <ArrowLeft size={16} />
          <span>PDFs</span>
        </button>

        {docs && docs.length > 1 && onSelectDoc ? (
          <select
            value={doc.id}
            onChange={(e) => onSelectDoc(e.target.value)}
            aria-label="Cambiar documento PDF"
            title={doc.name}
            className="h-9 min-w-0 flex-1 cursor-pointer truncate rounded-xl border border-line/60 bg-surface px-2 text-xs font-semibold text-ink outline-none focus:border-accent"
          >
            {docs.map((d) => (
              <option key={d.id} value={d.id} className="bg-surface-strong text-ink">
                {d.name}
              </option>
            ))}
          </select>
        ) : (
          <h3 className="min-w-0 flex-1 truncate px-1 text-sm font-semibold" title={doc.name}>
            {doc.name}
          </h3>
        )}

        {onToggleCompanion && (
          <>
            <button
              type="button"
              onClick={() => onToggleCompanion('notes')}
              aria-pressed={companion === 'notes'}
              aria-label="Apuntes de esta asignatura"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
                companion === 'notes' ? 'bg-accent text-bg shadow-xs' : 'bg-surface text-muted'
              }`}
            >
              <StickyNote size={16} />
            </button>
            <button
              type="button"
              onClick={() => onToggleCompanion('topics')}
              aria-pressed={companion === 'topics'}
              aria-label="Temario de esta asignatura"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
                companion === 'topics' ? 'bg-accent text-bg shadow-xs' : 'bg-surface text-muted'
              }`}
            >
              <ListChecks size={16} />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => setViewMode((m) => (m === 'edit' ? 'view' : 'edit'))}
          aria-pressed={viewMode === 'edit'}
          aria-label={viewMode === 'edit' ? 'Volver a modo lectura' : 'Anotar / subrayar PDF'}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
            viewMode === 'edit' ? 'bg-accent text-bg shadow-xs' : 'bg-surface text-muted'
          }`}
        >
          {viewMode === 'edit' ? <Eye size={16} /> : <Pencil size={16} />}
        </button>
      </div>

      {/* Barra superior escritorio: documento, páginas, zoom, modo lectura */}
      <div className="hidden shrink-0 flex-wrap items-center gap-2 border-b border-line/60 px-3 py-2 md:flex">
        <button
          type="button"
          onClick={onToggleSidebar}
          title={sidebarOpen ? 'Ocultar lista de documentos' : 'Mostrar lista de documentos'}
          aria-label={sidebarOpen ? 'Ocultar lista de documentos' : 'Mostrar lista de documentos'}
          className={btn(false)}
        >
          {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          {expanded && !sidebarOpen && <span className="hidden sm:inline">Documentos</span>}
        </button>

        {docs && docs.length > 1 && onSelectDoc ? (
          <select
            value={doc.id}
            onChange={(e) => onSelectDoc(e.target.value)}
            aria-label="Cambiar documento PDF"
            title={doc.name}
            className="min-w-0 max-w-xs flex-1 cursor-pointer truncate rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-sm font-semibold text-ink outline-none transition hover:border-line hover:bg-surface focus:border-accent"
          >
            {docs.map((d) => (
              <option key={d.id} value={d.id} className="bg-surface-strong text-ink">
                {d.name}
              </option>
            ))}
          </select>
        ) : (
          <h3 className="min-w-0 flex-1 truncate text-sm font-semibold" title={doc.name}>
            {doc.name}
          </h3>
        )}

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
              type="text"
              inputMode="numeric"
              value={pageDraft ?? String(pageNum)}
              onFocus={(e) => {
                setPageDraft(String(pageNum))
                e.currentTarget.select()
              }}
              onChange={(e) => setPageDraft(e.target.value.trim())}
              onBlur={commitPage}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') e.currentTarget.blur()
                else if (e.key === 'Escape') {
                  setPageDraft(null)
                  e.currentTarget.blur()
                }
              }}
              aria-label="Número de página"
              title="Escribe el número de página y pulsa Intro"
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
            onClick={() => {
              captureScrollRatio()
              setFit(true)
            }}
            title="Ajustar al ancho"
            aria-label="Ajustar al ancho"
            aria-pressed={fit}
            className={btn(fit)}
          >
            <MoveHorizontal size={15} />
          </button>
        </div>

        {/* Toggle Ver / Editar: muestra el modo al que irás al pulsar */}
        <span className="mx-0.5 h-5 w-px bg-line" />
        <button
          type="button"
          onClick={() => setViewMode((m) => (m === 'edit' ? 'view' : 'edit'))}
          title={
            viewMode === 'edit'
              ? 'Cambiar a modo lectura (oculta herramientas)'
              : 'Cambiar a modo edición'
          }
          aria-label={viewMode === 'edit' ? 'Cambiar a modo lectura' : 'Cambiar a modo edición'}
          className={btn(viewMode === 'view')}
        >
          {viewMode === 'edit' ? <Eye size={15} /> : <Pencil size={15} />}
          <span className="ml-1 hidden sm:inline">{viewMode === 'edit' ? 'Ver' : 'Editar'}</span>
        </button>

        {expanded ? (
          <button
            type="button"
            onClick={handleToggleExpanded}
            title="Salir del modo grande (Esc o F)"
            aria-label="Salir del modo grande"
            className="flex items-center gap-1.5 rounded-lg border border-line bg-surface-strong px-2.5 py-1.5 text-xs font-semibold text-ink shadow-2xs transition hover:border-red-400/60 hover:bg-red-500/15 hover:text-red-300"
          >
            <X size={15} strokeWidth={2.5} />
            <span>Salir</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleToggleExpanded}
            title="Abrir PDF en modo grande (F)"
            aria-label="Abrir PDF en modo grande"
            className="flex items-center gap-1.5 rounded-lg bg-accent-soft px-2.5 py-1.5 text-xs font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
          >
            <Maximize size={14} />
            <span className="hidden sm:inline">Ampliar</span>
          </button>
        )}
      </div>

      {/* Herramientas de anotación — solo en modo edición (una fila desplazable en móvil) */}
      {viewMode === 'edit' && (
        <div className="no-scrollbar flex shrink-0 flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-line/60 px-2 py-1.5 sm:flex-wrap sm:gap-2 sm:px-3">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                if (t.id !== 'none' && t.id !== 'highlighter') {
                  window.getSelection()?.removeAllRanges()
                }
                setTool(t.id)
              }}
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
            <ImagePlus size={15} />
            <span className="hidden xl:inline">Subir imagen</span>
            <span className="xl:hidden">Imagen</span>
          </button>

          <button
            type="button"
            onClick={addBlankPageBelow}
            disabled={!pdf}
            title="Añadir una página en blanco justo debajo de la página actual"
            className={`${btn(false)} disabled:opacity-40`}
          >
            <FilePlus size={15} />
            <span className="hidden xl:inline">Añadir pág. en blanco</span>
            <span className="xl:hidden">+ Pág. blanco</span>
          </button>

          <span className="mx-1 h-5 w-px bg-line" />

          <div className="flex gap-1.5" role="group" aria-label="Color">
            {PDF_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Color ${c}`}
                aria-pressed={color === c}
                style={{ background: c }}
                className={`h-5 w-5 rounded-full transition hover:scale-110 ${
                  color === c
                    ? 'ring-2 ring-accent-strong ring-offset-1 ring-offset-transparent'
                    : ''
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
                aria-pressed={sizeIdx === i}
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
              disabled={past.length === 0}
              title="Deshacer (Ctrl+Z)"
              aria-label="Deshacer"
              className={`${btn(false)} disabled:opacity-40`}
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={future.length === 0}
              title="Rehacer (Ctrl+Y / Ctrl+Shift+Z)"
              aria-label="Rehacer"
              className={`${btn(false)} disabled:opacity-40`}
            >
              <Redo2 size={15} />
            </button>
            <button
              type="button"
              onClick={clearPage}
              disabled={!items.length}
              title="Borrar todas las anotaciones de esta página"
              className={`${btn(false)} disabled:opacity-40`}
            >
              <Eraser size={15} />
              <span className="hidden xl:inline">Borrar anotaciones</span>
              <span className="xl:hidden">Limpiar</span>
            </button>
            {currentSpec?.kind === 'blank' && (
              <button
                type="button"
                onClick={deleteBlankPage}
                title="Eliminar esta página en blanco del documento"
                className="flex items-center gap-1 rounded-lg bg-red-500/15 px-2 py-1.5 text-xs font-medium text-red-400 transition hover:bg-red-500 hover:text-white"
              >
                <Trash2 size={14} />
                <span className="hidden xl:inline">Eliminar pág. en blanco</span>
                <span className="xl:hidden">Quitar pág.</span>
              </button>
            )}
          </span>
        </div>
      )}

      {/* Zona de lectura continua tipo Chrome PDF Viewer: hueco entre páginas y scroll libre */}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        onMouseDown={(e) => {
          if (e.button !== 0 || viewMode === 'view' || tool !== 'highlighter') return
          hlDragRef.current = {
            x: e.clientX,
            y: e.clientY,
            target: e.target as HTMLElement | null
          }
          for (const el of textLayerRefs.current.values()) {
            el?.classList.add('selecting')
          }
        }}
        onContextMenu={(e) => {
          if (!pdf) return
          e.preventDefault()
          const selectedText = window.getSelection()?.toString().trim() ?? ''
          setMenu({ x: e.clientX, y: e.clientY, selectedText })
        }}
        className="reader-bg min-h-0 flex-1 overflow-auto p-1.5 sm:p-6"
      >
        {error ? (
          <div className="mx-auto mt-10 max-w-md space-y-4 rounded-xl border border-dashed border-line bg-surface/80 p-6 text-center text-sm text-muted">
            <p className="whitespace-pre-line break-all">{error}</p>
            {onRelocate && (
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={onRelocate}
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-bg shadow-xs transition hover:opacity-90"
                >
                  Localizar archivo PDF…
                </button>
                <p className="text-[11px] text-muted">
                  Tus subrayados y anotaciones de este documento se conservarán intactos.
                </p>
              </div>
            )}
          </div>
        ) : !pdf ? (
          <p className="mt-10 text-center text-sm text-muted">Abriendo documento…</p>
        ) : (
          <div className="flex flex-col items-center gap-3 pb-8 sm:gap-6">
            {docState.pages.map((spec, idx) => {
              const k = pageKeyOf(spec)
              const pageItems = docState.ann[k] ?? EMPTY_ITEMS
              return (
                <PdfPageItem
                  key={k}
                  pageKey={k}
                  pageIndex={idx}
                  spec={spec}
                  pdf={pdf}
                  scrollRootRef={scrollRef}
                  defaultSize={defaultSize}
                  renderScale={current}
                  items={pageItems}
                  tool={viewMode === 'view' ? 'none' : tool}
                  color={color}
                  size={size}
                  readOnly={viewMode === 'view'}
                  onUpdateForKey={updateForKey}
                  onRegisterRef={registerPageRef}
                  onRegisterTextLayer={registerTextLayer}
                />
              )
            })}
          </div>
        )}
      </div>

      {/* Barra inferior móvil: páginas y zoom al alcance del pulgar */}
      {pdf && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line/60 bg-surface-strong/90 px-2.5 py-2 md:hidden">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => goTo(pageNum - 1)}
              disabled={pageNum <= 1}
              aria-label="Página anterior"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-ink transition active:scale-95 disabled:opacity-35"
            >
              <ChevronLeft size={18} />
            </button>
            <span className="flex items-center gap-1 text-xs text-muted">
              <input
                type="text"
                inputMode="numeric"
                value={pageDraft ?? String(pageNum)}
                onFocus={(e) => {
                  setPageDraft(String(pageNum))
                  e.currentTarget.select()
                }}
                onChange={(e) => setPageDraft(e.target.value.trim())}
                onBlur={commitPage}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Enter') e.currentTarget.blur()
                  else if (e.key === 'Escape') {
                    setPageDraft(null)
                    e.currentTarget.blur()
                  }
                }}
                aria-label="Número de página"
                className="h-9 w-11 rounded-xl border border-line bg-surface px-1 text-center text-xs font-semibold text-ink outline-none focus:border-accent"
              />
              <span className="text-xs font-medium">/ {total || '–'}</span>
            </span>
            <button
              type="button"
              onClick={() => goTo(pageNum + 1)}
              disabled={pageNum >= total}
              aria-label="Página siguiente"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-ink transition active:scale-95 disabled:opacity-35"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => zoom(-0.15)}
              disabled={current <= MIN_SCALE}
              aria-label="Alejar"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-ink transition active:scale-95 disabled:opacity-35"
            >
              <ZoomOut size={16} />
            </button>
            <button
              type="button"
              onClick={() => {
                captureScrollRatio()
                setFit(true)
              }}
              aria-label="Ajustar al ancho"
              aria-pressed={fit}
              className={`flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition ${
                fit ? 'bg-accent text-bg' : 'bg-surface text-muted'
              }`}
            >
              <MoveHorizontal size={14} />
              <span>{fit ? 'Ajust.' : `${Math.round(current * 100)}%`}</span>
            </button>
            <button
              type="button"
              onClick={() => zoom(0.15)}
              disabled={current >= MAX_SCALE}
              aria-label="Acercar"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-ink transition active:scale-95 disabled:opacity-35"
            >
              <ZoomIn size={16} />
            </button>
          </div>
        </div>
      )}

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
              left: Math.min(menu.x, window.innerWidth - 220),
              top: Math.min(menu.y, window.innerHeight - (menu.selectedText ? 210 : 130))
            }}
            className="fixed z-50 w-52 overflow-hidden rounded-xl border border-line bg-surface-strong py-1 shadow-xl"
          >
            {menu.selectedText && (
              <>
                {viewMode !== 'view' && (
                  <button
                    role="menuitem"
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setMenu(null)
                      highlightCurrentSelection()
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-accent-strong hover:bg-accent-soft"
                  >
                    <Highlighter size={13} /> Subrayar selección
                  </button>
                )}
                <button
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    const txt = menu.selectedText
                    setMenu(null)
                    void navigator.clipboard.writeText(txt).then(() => setNotice('Texto copiado'))
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-accent-soft"
                >
                  <Copy size={13} /> Copiar texto
                </button>
                <div className="my-1 border-t border-line/60" />
              </>
            )}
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
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                setMenu(null)
                addBlankPageBelow()
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-accent-soft"
            >
              <FilePlus size={13} /> Añadir pág. en blanco debajo
            </button>
          </div>
        </>
      )}
    </div>
  )
}
