import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  BookOpen,
  FileText,
  FolderSearch,
  ListChecks,
  Maximize,
  MoreVertical,
  PanelLeftOpen,
  Pencil,
  Search,
  StickyNote,
  Trash2,
  TriangleAlert,
  Upload,
  X
} from 'lucide-react'
import type { PdfDocMeta } from '../../../shared/types'
import type { FullSubject } from '../../../lib/subjects'
import {
  addDocByPath,
  addDocFromBlob,
  deleteDoc,
  getLocalDocData,
  listAllDocs,
  listDocs,
  updateDoc
} from '../../../lib/pdfStore'
import { platformAdapter } from '../../../services/platformAdapter'
import ErrorBoundary from '../../ui/ErrorBoundary'
import { useConfirm } from '../../ui/ConfirmProvider'
import { isDialogOpen } from '../../../hooks/useDialogA11y'
import { useBackHandler } from '../../../lib/backHandler'
import { RailPomodoro, StudyCompanion, type CompanionTab } from './StudyCompanion'

// pdf.js es pesado: solo se descarga al abrir un documento
const PdfViewer = lazy(() => import('./PdfViewer'))

const lastKey = (subjectId: string): string => `study-center:pdf-active:${subjectId}`
const COMPANION_KEY = 'study-center:pdf-companion'

const fmtSize = (b: number): string =>
  b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`

/**
 * Espacio de estudio de una asignatura: barra lateral de documentos (plegable) a la
 * izquierda, visor a pantalla amplia y panel opcional de Apuntes / Temario a la derecha.
 * Modo pantalla completa opcional.
 */
export default function StudySpace({
  subject,
  initialDocId = null,
  onDocsChange
}: {
  subject: FullSubject
  initialDocId?: string | null
  onDocsChange?: (docs: PdfDocMeta[]) => void
}): React.JSX.Element {
  const subjectId = subject.id
  const askConfirm = useConfirm()
  const [docs, setDocs] = useState<PdfDocMeta[]>([])
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  )
  const [lastDocId, setLastDocId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(lastKey(subjectId))
    } catch {
      return null
    }
  })
  const [companion, setCompanion] = useState<CompanionTab | null>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) return null
    try {
      const v = localStorage.getItem(COMPANION_KEY)
      return v === 'notes' || v === 'topics' ? v : null
    } catch {
      return null
    }
  })
  const [lastCompanion, setLastCompanion] = useState<CompanionTab>(companion ?? 'notes')
  const [activeId, setActiveId] = useState<string | null>(initialDocId)
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 1024)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(max-width: 767px)')
    const onChange = (e: MediaQueryListEvent): void => {
      setIsMobile(e.matches)
      if (e.matches) {
        setCompanion(null)
        setExpanded(false)
      }
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [missing, setMissing] = useState<Set<string>>(() => new Set())
  const [dragging, setDragging] = useState(false)
  const [menuState, setMenuState] = useState<{
    id: string
    top?: number
    bottom?: number
    right: number
  } | null>(null)
  const menuId = menuState?.id ?? null
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [docQuery, setDocQuery] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const supportsNativePaths = platformAdapter.pdf.supportsNativeFilePaths()

  const toggleCompanion = useCallback(
    (tab: CompanionTab): void => {
      setLastCompanion(tab)
      const next = companion === tab ? null : tab
      setCompanion(next)
      if (next !== null && typeof window !== 'undefined' && window.innerWidth < 1360) {
        setSidebarOpen(false)
      }
      try {
        if (next) localStorage.setItem(COMPANION_KEY, next)
        else localStorage.removeItem(COMPANION_KEY)
      } catch {
        /* ignore */
      }
    },
    [companion]
  )

  const handleToggleSidebar = useCallback((): void => {
    const next = !sidebarOpen
    setSidebarOpen(next)
    if (next && typeof window !== 'undefined' && window.innerWidth < 1150) {
      setCompanion(null)
    }
  }, [sidebarOpen])

  const select = useCallback(
    (id: string | null): void => {
      setActiveId(id)
      if (id) {
        setLastDocId(id)
        try {
          localStorage.setItem(lastKey(subjectId), id)
        } catch {
          /* ignore */
        }
        if (window.innerWidth < 768) setSidebarOpen(false)
      } else {
        if (window.innerWidth < 768) {
          setCompanion(null)
          setExpanded(false)
        } else {
          try {
            localStorage.removeItem(lastKey(subjectId))
          } catch {
            /* ignore */
          }
        }
      }
    },
    [subjectId]
  )

  const sidebarBeforeExpand = useRef(sidebarOpen)

  const enterExpanded = useCallback((): void => {
    setExpanded((prev) => {
      if (prev) return prev
      sidebarBeforeExpand.current = sidebarOpen
      setSidebarOpen(false)
      return true
    })
  }, [sidebarOpen])

  const exitExpanded = useCallback((): void => {
    setExpanded((prev) => {
      if (!prev) return prev
      setSidebarOpen(sidebarBeforeExpand.current)
      return false
    })
  }, [])

  const toggleExpanded = useCallback((): void => {
    if (expanded) exitExpanded()
    else enterExpanded()
  }, [expanded, enterExpanded, exitExpanded])

  const openExpandedPdf = (d: PdfDocMeta): void => {
    setMenuState(null)
    select(d.id)
    enterExpanded()
  }

  const refresh = useCallback(async (): Promise<PdfDocMeta[]> => {
    const list = await listDocs(subjectId)
    setDocs(list)
    onDocsChange?.(list)
    return list
  }, [subjectId, onDocsChange])

  // Cargar la lista y reabrir el documento elegido o (en escritorio) el último que se estaba leyendo
  useEffect(() => {
    let cancelled = false
    listDocs(subjectId)
      .then((list) => {
        if (cancelled) return
        setDocs(list)
        onDocsChange?.(list)
        const storedLast = localStorage.getItem(lastKey(subjectId))
        setLastDocId(storedLast && list.some((d) => d.id === storedLast) ? storedLast : null)
        const mobileNow = typeof window !== 'undefined' && window.innerWidth < 768
        const target = initialDocId ?? (mobileNow ? null : storedLast)
        if (target && list.some((d) => d.id === target)) {
          setActiveId(target)
          localStorage.setItem(lastKey(subjectId), target)
        } else {
          setActiveId(null)
        }
      })
      .catch(() => !cancelled && setError('No se pudo acceder al almacenamiento local.'))
    return () => {
      cancelled = true
    }
  }, [subjectId, initialDocId, onDocsChange])

  // Comprobar proactivamente si los PDFs vinculados sin respaldo en la nube siguen disponibles
  useEffect(() => {
    let cancelled = false
    const withPath = docs.filter((d): d is PdfDocMeta & { path: string } => Boolean(d.path))
    Promise.all(
      withPath.map(async (d) => {
        if (d.storagePath) return null
        if (supportsNativePaths) {
          return (await platformAdapter.pdf.stat(d.path)) ? null : d.id
        }
        return (await getLocalDocData(d)) ? null : d.id
      })
    ).then((ids) => {
      if (!cancelled) setMissing(new Set(ids.filter((id): id is string => id !== null)))
    })
    return () => {
      cancelled = true
    }
  }, [docs, supportsNativePaths])

  // Esc cierra primero menú contextual, panel lateral en móvil, pantalla completa o lector móvil
  const inMobileReader = isMobile && docs.some((d) => d.id === activeId)
  useEffect(() => {
    if (!expanded && !menuId && !(isMobile && companion) && !inMobileReader) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      if (isDialogOpen()) return
      if (menuId) {
        e.stopPropagation()
        setMenuState(null)
        return
      }
      if (isMobile && companion) {
        e.stopPropagation()
        setCompanion(null)
        return
      }
      if (expanded && !(e.target as HTMLElement)?.matches('textarea,input')) {
        e.stopPropagation()
        exitExpanded()
        return
      }
      if (inMobileReader && !(e.target as HTMLElement)?.matches('textarea,input')) {
        e.stopPropagation()
        select(null)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [expanded, menuId, isMobile, companion, inMobileReader, exitExpanded, select])

  useBackHandler(
    Boolean(menuId) || (isMobile && Boolean(companion)) || expanded || inMobileReader,
    () => {
      if (menuId) {
        setMenuState(null)
        return true
      }
      if (isMobile && companion) {
        setCompanion(null)
        return true
      }
      if (expanded) {
        exitExpanded()
        return true
      }
      if (inMobileReader) {
        select(null)
        return true
      }
      return false
    }
  )

  useEffect(() => {
    if (!menuId) return
    const close = (): void => setMenuState(null)
    window.addEventListener('resize', close)
    return () => window.removeEventListener('resize', close)
  }, [menuId])

  /** Añade PDFs por ruta: no se copian, siguen en su ubicación original. */
  const addPaths = async (infos: { path: string; name: string; size: number }[]): Promise<void> => {
    if (!infos.length) return
    setBusy(true)
    setError(null)
    let newest: string | null = null
    try {
      const { countPages } = await import('../../../lib/pdfjs')
      const known = new Set(docs.map((d) => d.path))
      for (const info of infos) {
        if (!info.name.toLowerCase().endsWith('.pdf')) {
          setError(`«${info.name}» no es un PDF.`)
          continue
        }
        if (known.has(info.path)) {
          setError(`«${info.name}» ya está en la lista.`)
          continue
        }
        try {
          const bytes = await platformAdapter.pdf.read(info.path)
          if (!bytes) throw new Error('missing')
          const pages = await countPages(bytes)
          newest = (await addDocByPath(subjectId, info, pages)).id
          known.add(info.path)
        } catch {
          setError(`«${info.name}» no se pudo leer: ¿está dañado o protegido?`)
        }
      }
      await refresh()
      if (newest) select(newest)
    } catch {
      setError('No se pudo registrar el archivo.')
    } finally {
      setBusy(false)
    }
  }

  /** Añade PDFs en Android / Web guardando el Blob en IndexedDB. */
  const addFilesFromInput = async (files: FileList): Promise<void> => {
    const list = Array.from(files)
    if (!list.length) return
    setBusy(true)
    setError(null)
    let newest: string | null = null
    try {
      const { countPages } = await import('../../../lib/pdfjs')
      for (const file of list) {
        if (!file.name.toLowerCase().endsWith('.pdf')) {
          setError(`«${file.name}» no es un PDF.`)
          continue
        }
        try {
          const bytes = new Uint8Array(await file.arrayBuffer())
          const pages = await countPages(bytes)
          newest = (await addDocFromBlob(subjectId, file, pages)).id
        } catch {
          setError(`«${file.name}» no se pudo leer: ¿está dañado o protegido?`)
        }
      }
      await refresh()
      if (newest) select(newest)
    } catch {
      setError('No se pudo registrar el archivo.')
    } finally {
      setBusy(false)
    }
  }

  const pick = async (): Promise<void> => {
    if (supportsNativePaths) {
      await addPaths(await platformAdapter.pdf.pick())
    } else {
      fileInputRef.current?.click()
    }
  }

  const dropFiles = (files: FileList): Promise<void> => {
    if (!supportsNativePaths) {
      return addFilesFromInput(files)
    }
    return addPaths(
      Array.from(files)
        .map((f) => ({ path: platformAdapter.pdf.pathOf(f), name: f.name, size: f.size }))
        .filter((i) => i.path)
    )
  }

  const remove = async (d: PdfDocMeta): Promise<void> => {
    setMenuState(null)
    const ok = await askConfirm({
      title: `¿Eliminar «${d.name}»?`,
      description:
        'Se quitará de Study Center junto con sus anotaciones. El archivo original en tu equipo no se borrará.',
      confirmLabel: 'Eliminar de la lista'
    })
    if (!ok) return
    if (activeId === d.id) select(null)
    try {
      localStorage.removeItem(`study-center:pdf-page:${d.id}`)
      localStorage.removeItem(`study-center:pdf-zoom:${d.id}`)
    } catch {
      /* ignore */
    }
    await deleteDoc(d.id)
    await refresh()
  }

  /** Reubica un PDF que se movió o renombró en el equipo sin perder sus anotaciones. */
  const relocateDoc = async (d: PdfDocMeta): Promise<void> => {
    setMenuState(null)
    setError(null)
    setNotice(null)
    if (!supportsNativePaths) {
      setNotice('La reubicación por carpeta solo está disponible en la versión de escritorio.')
      return
    }
    try {
      const picked = await platformAdapter.pdf.pick(false)
      const info = picked[0]
      if (!info) return
      await updateDoc(d.id, { path: info.path, size: info.size })
      await refresh()
    } catch {
      setError('No se pudo actualizar la ubicación del archivo.')
    }
  }

  /** Busca en una carpeta todos los PDFs perdidos por nombre de archivo sin perder anotaciones. */
  const relinkFromFolder = async (): Promise<void> => {
    if (!supportsNativePaths) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const allDocs = await listAllDocs()
      const withPath = allDocs.filter((d): d is PdfDocMeta & { path: string } => Boolean(d.path))
      const checks = await Promise.all(
        withPath.map(async (d) =>
          (await platformAdapter.pdf.stat(d.path)) ? null : { id: d.id, path: d.path }
        )
      )
      const lost = checks.filter((x): x is { id: string; path: string } => x !== null)
      if (!lost.length) {
        await refresh()
        return
      }
      const found = await platformAdapter.pdf.relinkFolder(lost)
      if (found.length > 0) {
        await Promise.all(found.map((f) => updateDoc(f.id, { path: f.path, size: f.size })))
        await refresh()
        setNotice(`Se reubicaron ${found.length} de ${lost.length} documentos.`)
      } else {
        setNotice('No se encontró ninguno en esa carpeta.')
      }
    } catch {
      setError('No se pudo buscar en la carpeta seleccionada.')
    } finally {
      setBusy(false)
    }
  }

  const startRename = (d: PdfDocMeta): void => {
    setMenuState(null)
    setRenamingId(d.id)
    setRenameValue(d.name)
  }
  const commitRename = async (): Promise<void> => {
    const id = renamingId
    const name = renameValue.trim()
    setRenamingId(null)
    if (!id || !name) return
    await updateDoc(id, { name })
    await refresh()
  }

  const savePages = useCallback((id: string, pages: number): void => {
    setDocs((prev) => {
      const target = prev.find((x) => x.id === id)
      if (!target || target.pages === pages) return prev
      void updateDoc(id, { pages })
      return prev.map((x) => (x.id === id ? { ...x, pages } : x))
    })
  }, [])

  const filteredDocs = useMemo(() => {
    const q = docQuery.trim().toLowerCase()
    return q ? docs.filter((d) => d.name.toLowerCase().includes(q)) : docs
  }, [docs, docQuery])

  const active = useMemo(() => docs.find((d) => d.id === activeId), [docs, activeId])

  useEffect(() => {
    if (!active) return
    try {
      localStorage.setItem(
        'study-center:last-pdf',
        JSON.stringify({ subjectId, docId: active.id, name: active.name })
      )
    } catch {
      /* ignore */
    }
  }, [active, subjectId])

  const handleActivePages = useCallback(
    (n: number) => {
      if (activeId) savePages(activeId, n)
    },
    [activeId, savePages]
  )

  const onDragEnter = (e: React.DragEvent): void => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault()
      setDragging(true)
    }
  }

  const mobileReaderOpen = isMobile && Boolean(active)
  const showMobileList = isMobile && !active
  const showSidebar = showMobileList || (!isMobile && sidebarOpen)

  return (
    <div
      className={
        mobileReaderOpen
          ? 'fixed inset-0 z-50 bg-bg pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
          : expanded
            ? 'fixed inset-0 z-50 bg-bg pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pr-[calc(0.75rem+env(safe-area-inset-right,0px))] pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pl-[calc(0.75rem+env(safe-area-inset-left,0px))]'
            : 'relative'
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void addFilesFromInput(e.target.files)
          e.target.value = ''
        }}
      />
      <div
        onDragEnter={onDragEnter}
        onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          void dropFiles(e.dataTransfer.files)
        }}
        className={`relative flex overflow-hidden ${
          mobileReaderOpen
            ? 'h-full bg-bg'
            : showMobileList
              ? 'glass min-h-[22rem] flex-col'
              : `glass ${expanded ? 'h-full' : 'h-[82vh] min-h-[34rem]'}`
        }`}
      >
        {/* ── Barra lateral de documentos (lista a pantalla completa en móvil) ── */}
        {!mobileReaderOpen && (
          <aside
            inert={!showSidebar}
            aria-hidden={!showSidebar}
            style={showMobileList ? undefined : { width: showSidebar ? 248 : 0 }}
            className={
              showMobileList
                ? 'w-full bg-surface-strong/40'
                : `${
                    active ? 'absolute inset-y-0 left-0 z-20 md:static' : ''
                  } shrink-0 overflow-hidden border-r border-line/60 bg-surface-strong/95 transition-[width] duration-200 md:bg-surface-strong/40`
            }
          >
            <div className={`flex h-full flex-col ${showMobileList ? 'w-full' : 'w-62'}`}>
            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Documentos</h2>
                <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-strong">
                  {docs.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void pick()}
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-bg shadow-sm transition hover:opacity-90 disabled:opacity-50"
              >
                <Upload size={16} /> {busy ? 'Añadiendo…' : 'Añadir documento'}
              </button>
              {error && (
                <p role="alert" className="text-xs text-red-400">
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="text-xs font-medium text-accent-strong">
                  {notice}
                </p>
              )}
              {missing.size > 0 && (
                <div className="space-y-1.5 rounded-xl border border-red-400/30 bg-red-500/10 p-2.5 text-xs">
                  <p className="flex items-start gap-1.5 text-red-300">
                    <TriangleAlert size={14} className="mt-0.5 shrink-0 text-red-400" />
                    <span>
                      {supportsNativePaths
                        ? `${missing.size} PDF(s) no encontrados (¿cambiaste de PC o de carpeta?)`
                        : `${missing.size} PDF(s) vinculados desde otro dispositivo (súbelos aquí para verlos)`}
                    </span>
                  </p>
                  {supportsNativePaths && (
                    <button
                      type="button"
                      onClick={() => void relinkFromFolder()}
                      disabled={busy}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-medium text-ink transition hover:bg-accent-soft disabled:opacity-50"
                    >
                      <FolderSearch size={13} /> Buscar en carpeta…
                    </button>
                  )}
                </div>
              )}
              {docs.length >= 4 && (
                <div className="relative">
                  <Search
                    size={13}
                    className="pointer-events-none absolute top-2 left-2.5 text-muted"
                  />
                  <input
                    value={docQuery}
                    onChange={(e) => setDocQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && docQuery) {
                        e.stopPropagation()
                        setDocQuery('')
                      }
                    }}
                    placeholder="Filtrar PDFs…"
                    aria-label="Filtrar documentos PDF"
                    className="w-full rounded-lg border border-line bg-surface py-1 pr-6 pl-7 text-xs outline-none focus:border-accent"
                  />
                  {docQuery && (
                    <button
                      type="button"
                      onClick={() => setDocQuery('')}
                      aria-label="Limpiar filtro"
                      className="absolute top-1.5 right-2 text-muted hover:text-ink"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              )}
            </div>

            <ul
              onScroll={() => {
                if (menuId) setMenuState(null)
              }}
              className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3"
            >
              {docs.length === 0 && (
                <li className="mx-2 rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">
                  Sin documentos todavía.
                  <br />
                  Pulsa el botón o arrastra aquí tus PDFs.
                </li>
              )}
              {filteredDocs.map((d) => {
                const isActive = d.id === activeId
                const isMissing = missing.has(d.id)
                return (
                  <li key={d.id} className="relative">
                    {renamingId === d.id ? (
                      <input
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onFocus={(e) => e.currentTarget.select()}
                        onBlur={() => void commitRename()}
                        onKeyDown={(e) => {
                          e.stopPropagation()
                          if (e.key === 'Enter') e.currentTarget.blur()
                          if (e.key === 'Escape') setRenamingId(null)
                        }}
                        aria-label="Nuevo nombre del documento"
                        className="w-full rounded-xl border border-accent bg-surface-strong px-3 py-2.5 text-sm outline-none"
                      />
                    ) : (
                      <div
                        className={`group flex items-center rounded-xl border-l-4 transition ${
                          isActive
                            ? 'border-accent bg-accent-soft'
                            : 'border-transparent hover:bg-accent-soft/50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => select(d.id)}
                          onDoubleClick={() => {
                            if (!isMissing) openExpandedPdf(d)
                          }}
                          aria-current={isActive ? 'true' : undefined}
                          title={
                            isMissing && d.path
                              ? `No encontrado: ${d.path}`
                              : `${d.name} (doble clic para abrir en modo grande)`
                          }
                          className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2.5 text-left"
                        >
                          {isMissing ? (
                            <TriangleAlert size={18} className="shrink-0 text-red-400" />
                          ) : (
                            <FileText
                              size={18}
                              className={`shrink-0 ${isActive ? 'text-accent-strong' : 'text-muted'}`}
                            />
                          )}
                          <span className="min-w-0 flex-1">
                            <span
                              className={`block truncate text-sm ${isActive ? 'font-semibold' : 'font-medium'}`}
                              title={isMissing && d.path ? `No encontrado: ${d.path}` : d.name}
                            >
                              {d.name}
                            </span>
                            {isMissing ? (
                              <span className="text-[11px] text-red-400">No encontrado</span>
                            ) : (
                              <span className="flex items-center gap-1.5 text-[11px] text-muted">
                                <span>{fmtSize(d.size)}</span>
                                {showMobileList && lastDocId === d.id && (
                                  <span className="rounded bg-accent-soft px-1.5 py-0.2 text-[10px] font-semibold text-accent-strong">
                                    Último
                                  </span>
                                )}
                              </span>
                            )}
                          </span>
                          {d.pages !== undefined && (
                            <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-accent-strong">
                              {d.pages} pág.
                            </span>
                          )}
                        </button>
                        {!isMissing && (
                          <button
                            type="button"
                            onClick={() => openExpandedPdf(d)}
                            aria-label={`Abrir ${d.name} en modo grande`}
                            title="Abrir en modo grande"
                            className="rounded-lg p-1.5 text-muted opacity-80 transition group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-surface hover:text-accent-strong focus-visible:opacity-100 sm:opacity-0"
                          >
                            <Maximize size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            if (menuId === d.id) {
                              setMenuState(null)
                              return
                            }
                            const rect = e.currentTarget.getBoundingClientRect()
                            const spaceBelow = window.innerHeight - rect.bottom
                            const openUpward = spaceBelow < 176 && rect.top > spaceBelow
                            const right = Math.max(8, window.innerWidth - rect.right)
                            setMenuState(
                              openUpward
                                ? { id: d.id, bottom: window.innerHeight - rect.top + 4, right }
                                : { id: d.id, top: rect.bottom + 4, right }
                            )
                          }}
                          aria-label={`Opciones de ${d.name}`}
                          aria-haspopup="menu"
                          aria-expanded={menuId === d.id}
                          className="mr-1 rounded-lg p-1.5 text-muted transition hover:bg-surface hover:text-ink"
                        >
                          <MoreVertical size={15} />
                        </button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        </aside>
        )}

        {menuState &&
          (() => {
            const d = filteredDocs.find((doc) => doc.id === menuState.id)
            if (!d) return null
            const isMissing = missing.has(d.id)
            return createPortal(
              <>
                <div className="fixed inset-0 z-[60]" onClick={() => setMenuState(null)} />
                <div
                  role="menu"
                  style={{
                    top: menuState.top,
                    bottom: menuState.bottom,
                    right: menuState.right
                  }}
                  className="fixed z-[61] w-44 overflow-hidden rounded-xl border border-line bg-surface-strong py-1 shadow-xl"
                >
                  {!isMissing && (
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => openExpandedPdf(d)}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-accent-strong hover:bg-accent-soft"
                    >
                      <Maximize size={13} /> Abrir en modo grande
                    </button>
                  )}
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => startRename(d)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-accent-soft"
                  >
                    <Pencil size={13} /> Renombrar
                  </button>
                  {supportsNativePaths && (
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => void relocateDoc(d)}
                      title="Si moviste el PDF de carpeta, actualízalo sin perder tus anotaciones"
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-accent-soft"
                    >
                      <FolderSearch size={13} /> Localizar archivo…
                    </button>
                  )}
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => void remove(d)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-red-400 hover:bg-accent-soft"
                  >
                    <Trash2 size={13} /> Eliminar
                  </button>
                </div>
              </>,
              document.body
            )
          })()}

        {/* ── Área central de estudio ─────────────────────────────────── */}
        {!showMobileList && (
          <main className="min-w-0 flex-1">
            {active ? (
              <ErrorBoundary
                resetKey={`${active.id}|${active.path ?? ''}`}
                label="el visor PDF"
                compact
              >
                <Suspense
                  fallback={
                    <div
                      role="status"
                      className="reader-bg flex h-full items-center justify-center text-sm text-muted"
                    >
                      Abriendo visor…
                    </div>
                  }
                >
                  <PdfViewer
                    key={`${active.id}|${active.path ?? ''}`}
                    doc={active}
                    docs={docs}
                    onSelectDoc={select}
                    onPages={handleActivePages}
                    sidebarOpen={sidebarOpen}
                    onToggleSidebar={handleToggleSidebar}
                    expanded={expanded}
                    onToggleExpanded={toggleExpanded}
                    onRelocate={() => void relocateDoc(active)}
                    onBackToList={isMobile ? () => select(null) : undefined}
                    companion={companion}
                    onToggleCompanion={toggleCompanion}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : (
              <div className="reader-bg relative flex h-full items-center justify-center p-8">
                {!sidebarOpen && (
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    aria-label="Mostrar documentos"
                    className="absolute top-3 left-3 flex items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1.5 text-xs font-medium text-muted hover:text-ink"
                  >
                    <PanelLeftOpen size={16} />
                    <span>Documentos</span>
                  </button>
                )}
                {expanded && (
                  <button
                    type="button"
                    onClick={exitExpanded}
                    title="Salir del modo grande (Esc)"
                    aria-label="Salir del modo grande"
                    className="absolute top-3 right-3 flex items-center gap-1.5 rounded-lg border border-line bg-surface-strong px-2.5 py-1.5 text-xs font-semibold text-ink shadow-xs transition hover:border-red-400/60 hover:bg-red-500/15 hover:text-red-300"
                  >
                    <X size={15} strokeWidth={2.5} />
                    <span>Salir</span>
                  </button>
                )}
                <div className="max-w-sm text-center">
                  <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-soft text-accent-strong">
                    <BookOpen size={30} />
                  </span>
                  <h3 className="text-lg font-semibold">
                    Selecciona o sube un documento para empezar a estudiar
                  </h3>
                  <p className="mt-2 text-sm text-muted">
                    Lee, subraya y anota tus PDFs sin distracciones. También puedes arrastrar los
                    archivos aquí.
                  </p>
                  <button
                    type="button"
                    onClick={() => void pick()}
                    disabled={busy}
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-bg transition hover:opacity-90 disabled:opacity-50"
                  >
                    <Upload size={16} /> Subir documento
                  </button>
                </div>
              </div>
            )}
          </main>
        )}

        {/* ── Panel lateral opcional: Apuntes / Temario sin salir del PDF ── */}
        {companion && (
          <StudyCompanion
            subject={subject}
            tab={companion}
            onTab={(t) => {
              setLastCompanion(t)
              setCompanion(t)
              try {
                localStorage.setItem(COMPANION_KEY, t)
              } catch {
                /* ignore */
              }
            }}
            onClose={() => toggleCompanion(companion)}
          />
        )}

        {/* Raíl derecho compacto (solo escritorio): abrir Apuntes / Temario + reloj */}
        <div className="hidden w-11 shrink-0 flex-col items-center gap-1.5 border-l border-line/60 bg-surface-strong/40 p-1.5 md:flex">
          <button
            type="button"
            onClick={() => toggleCompanion('notes')}
            aria-pressed={companion === 'notes'}
            title="Apuntes de esta asignatura junto al PDF"
            aria-label="Apuntes junto al PDF"
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
              companion === 'notes'
                ? 'bg-accent text-bg shadow-xs'
                : 'text-muted hover:bg-accent-soft hover:text-ink'
            }`}
          >
            <StickyNote size={16} />
          </button>
          <button
            type="button"
            onClick={() => toggleCompanion('topics')}
            aria-pressed={companion === 'topics'}
            title="Temario y vueltas junto al PDF"
            aria-label="Temario junto al PDF"
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
              companion === 'topics'
                ? 'bg-accent text-bg shadow-xs'
                : 'text-muted hover:bg-accent-soft hover:text-ink'
            }`}
          >
            <ListChecks size={16} />
          </button>
          {!expanded && companion === null && (
            <span className="my-auto text-[9px] font-medium text-muted [writing-mode:vertical-rl]">
              {lastCompanion === 'notes' ? 'Apuntes' : 'Temario'}
            </span>
          )}
          <div className="mt-auto w-full">
            <RailPomodoro />
          </div>
        </div>

        {/* Indicador de arrastrar y soltar */}
        {dragging && (
          <div className="pointer-events-none absolute inset-2 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-bg/80 text-center backdrop-blur-sm">
            <p className="flex items-center gap-2 text-base font-semibold text-accent-strong">
              <Upload size={20} /> Suelta tus PDFs para subirlos
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
