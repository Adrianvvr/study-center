import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  FileText,
  HelpCircle,
  ListTree,
  Loader2,
  NotebookPen,
  Quote,
  RotateCcw,
  SearchCheck,
  Sparkles,
  StickyNote,
  X
} from 'lucide-react'
import type { AiChatMessage, AiError, AiQuickAction } from '../../shared/types'
import { useData } from '../../context/DataContext'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import AiMessageContent, { aiResponseToNoteFormat } from './AiMessageContent'

export interface AiContextSource {
  sourceType: 'note' | 'pdf' | 'subject'
  sourceId?: string
  sourceTitle: string
  subjectId: string | null
  subjectName?: string
  /** Obtiene el texto vivo (p. ej. el contenido actual del editor o las notas de la asignatura) */
  getText?: () => string
  pdfPath?: string
  loadPdfBytes?: () => Promise<Uint8Array | null>
}

interface ChatItem extends AiChatMessage {
  id: string
  excerpt?: string
}

interface AiAssistantPanelProps {
  source: AiContextSource
  onClose?: () => void
  /** Si se muestra como cabecera propia (true en el drawer; false cuando StudyCompanion ya tiene tabs) */
  showHeader?: boolean
}

export default function AiAssistantPanel({
  source,
  onClose,
  showHeader = false
}: AiAssistantPanelProps): React.JSX.Element {
  const { addNote } = useData()
  const panelRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const [messages, setMessages] = useState<ChatItem[]>([])
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<AiError | null>(null)
  const [liveSelection, setLiveSelection] = useState<string>('')
  const [attachedExcerpt, setAttachedExcerpt] = useState<string>('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [savedNoteIds, setSavedNoteIds] = useState<Set<string>>(() => new Set())

  // Si el usuario cambia de documento PDF o de nota, limpiamos errores y selección adjunta
  const sourceKey = `${source.sourceType}:${source.sourceId ?? source.sourceTitle}`
  const prevSourceKey = useRef(sourceKey)
  useEffect(() => {
    if (prevSourceKey.current !== sourceKey) {
      prevSourceKey.current = sourceKey
      setMessages([])
      setError(null)
      setAttachedExcerpt('')
    }
  }, [sourceKey])

  // Detecta texto seleccionado en el PDF o en el apunte (ignorando selecciones dentro del propio panel IA)
  useEffect(() => {
    const onSel = (): void => {
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed) {
        setLiveSelection('')
        return
      }
      const anchor = sel.anchorNode
      if (anchor && panelRef.current?.contains(anchor)) return
      const txt = sel.toString().replace(/\s+/g, ' ').trim()
      setLiveSelection(txt.length >= 12 ? txt.slice(0, 1200) : '')
    }
    document.addEventListener('selectionchange', onSel)
    return () => document.removeEventListener('selectionchange', onSel)
  }, [])

  // Autoscroll suave al recibir respuesta
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, loading, error])

  const send = useCallback(
    async (opts?: { prompt?: string; action?: AiQuickAction; label?: string }): Promise<void> => {
      if (loading) return
      const userText = (opts?.prompt ?? draft).trim()
      if (!userText && !opts?.action) return

      const displayLabel =
        opts?.label ??
        userText ??
        (opts?.action === 'explain'
          ? 'Explícame lo más importante de forma sencilla'
          : opts?.action === 'keypoints'
            ? 'Saca las ideas clave de examen'
            : opts?.action === 'challenge'
              ? 'Ponme a prueba con una pregunta'
              : 'Revisa qué puntos conviene reforzar')

      const excerptToSend = attachedExcerpt || undefined
      const userMsg: ChatItem = {
        id: crypto.randomUUID(),
        role: 'user',
        content: displayLabel,
        excerpt: excerptToSend
      }

      const nextHistory = [...messages, userMsg]
      setMessages(nextHistory)
      if (!opts?.prompt && !opts?.action) setDraft('')
      setAttachedExcerpt('')
      setError(null)
      setLoading(true)

      try {
        let pdfBytes: Uint8Array | undefined
        if (source.sourceType === 'pdf' && !source.pdfPath && source.loadPdfBytes) {
          const b = await source.loadPdfBytes()
          if (b) pdfBytes = b
        }

        const apiMessages: AiChatMessage[] =
          opts?.action && messages.length === 0
            ? []
            : nextHistory.map((m) => ({ role: m.role, content: m.content }))

        const res = await window.api.ai.ask({
          sourceType: source.sourceType,
          sourceTitle: source.sourceTitle,
          subjectName: source.subjectName,
          text: source.getText ? source.getText() : undefined,
          pdfPath: source.pdfPath,
          pdfBytes,
          selectedExcerpt: excerptToSend,
          action: opts?.action,
          messages: apiMessages
        })

        if (!res.ok) {
          setError(res.error)
          return
        }

        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: res.data.answer
          }
        ])
      } catch {
        setError({
          code: 'UNKNOWN_ERROR',
          message: 'No se pudo completar la consulta. Inténtalo de nuevo.'
        })
      } finally {
        setLoading(false)
      }
    },
    [loading, draft, attachedExcerpt, messages, source]
  )

  const handleCopy = (msg: ChatItem): void => {
    void navigator.clipboard?.writeText(msg.content)
    setCopiedId(msg.id)
    setTimeout(() => setCopiedId((cur) => (cur === msg.id ? null : cur)), 1800)
  }

  const handleSaveAsNote = (msg: ChatItem): void => {
    if (savedNoteIds.has(msg.id)) return
    const { plain, html } = aiResponseToNoteFormat(msg.content)
    addNote(source.subjectId, {
      title: `IA · ${source.sourceTitle}`,
      content: plain,
      contentHtml: html
    })
    setSavedNoteIds((prev) => new Set(prev).add(msg.id))
  }

  const quickActions: { id: AiQuickAction; label: string; desc: string; icon: React.ReactNode }[] =
    [
      {
        id: 'explain',
        label: 'Explicar sencillo',
        desc: 'Conceptos difíciles con ejemplos claros',
        icon: <BookOpen size={14} />
      },
      {
        id: 'keypoints',
        label: 'Ideas clave',
        desc: 'Lo esencial de cara al examen',
        icon: <ListTree size={14} />
      },
      {
        id: 'challenge',
        label: 'Ponme a prueba',
        desc: 'Pregunta corta y corrige tu respuesta',
        icon: <HelpCircle size={14} />
      },
      {
        id: 'gaps',
        label: source.sourceType === 'pdf' ? 'Guía de repaso' : 'Detectar lagunas',
        desc:
          source.sourceType === 'pdf'
            ? 'Qué puntos requieren más atención'
            : 'Qué falta o conviene ampliar',
        icon: <SearchCheck size={14} />
      }
    ]

  const sourceIcon =
    source.sourceType === 'pdf' ? (
      <FileText size={12} className="shrink-0 text-accent-strong" />
    ) : (
      <StickyNote size={12} className="shrink-0 text-accent-strong" />
    )

  return (
    <div ref={panelRef} className="flex h-full min-h-0 flex-col">
      {/* Cabecera opcional (cuando se abre como panel propio en Notas) */}
      {showHeader && (
        <header className="flex items-center justify-between gap-2 border-b border-line/60 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-strong">
              <Sparkles size={13} />
            </span>
            <h3 className="truncate text-sm font-semibold text-ink">Asistente de estudio</h3>
          </div>
          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([])
                  setError(null)
                }}
                title="Nueva consulta"
                aria-label="Nueva consulta"
                className="rounded-lg p-1.5 text-muted transition hover:bg-surface hover:text-ink"
              >
                <RotateCcw size={14} />
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                title="Cerrar asistente"
                aria-label="Cerrar asistente"
                className="rounded-lg p-1.5 text-muted transition hover:bg-surface hover:text-ink"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </header>
      )}

      {/* Barra sutil de contexto actual */}
      <div className="flex items-center justify-between gap-2 border-b border-line/40 bg-surface/40 px-3 py-1.5 text-[11px] text-muted">
        <span className="flex min-w-0 items-center gap-1.5 truncate" title={source.sourceTitle}>
          {sourceIcon}
          <span className="truncate font-medium text-ink/85">{source.sourceTitle}</span>
        </span>
        {!showHeader && messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setMessages([])
              setError(null)
            }}
            title="Limpiar conversación"
            className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-muted transition hover:bg-surface-strong hover:text-ink"
          >
            <RotateCcw size={11} /> Limpiar
          </button>
        )}
      </div>

      {/* Área central: sugerencias limpias o conversación */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {messages.length === 0 && !loading && !error ? (
          <div className="space-y-3 pt-1">
            <p className="px-1 text-xs leading-relaxed text-muted">
              Haz cualquier consulta rápida sobre este material o elige un atajo:
            </p>
            <div className="grid gap-2">
              {quickActions.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => void send({ action: a.id, label: a.label })}
                  className="group flex items-start gap-2.5 rounded-xl border border-line/70 bg-surface/75 p-2.5 text-left transition hover:border-accent/60 hover:bg-surface-strong"
                >
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-strong transition group-hover:bg-accent group-hover:text-bg">
                    {a.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-ink">{a.label}</span>
                    <span className="block text-[11px] text-muted">{a.desc}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) =>
            m.role === 'user' ? (
              <div key={m.id} className="flex flex-col items-end gap-1">
                {m.excerpt && (
                  <p className="max-w-[90%] truncate rounded-lg border border-line/60 bg-surface/60 px-2 py-1 text-[10px] italic text-muted">
                    «{m.excerpt}»
                  </p>
                )}
                <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-accent px-3 py-2 text-xs font-medium text-bg shadow-2xs">
                  {m.content}
                </div>
              </div>
            ) : (
              <div
                key={m.id}
                className="group rounded-2xl border border-line/60 bg-surface/80 p-3 shadow-2xs"
              >
                <AiMessageContent content={m.content} />
                <div className="mt-2.5 flex items-center justify-end gap-1.5 border-t border-line/40 pt-1.5">
                  <button
                    type="button"
                    onClick={() => handleCopy(m)}
                    className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-muted transition hover:bg-surface-strong hover:text-ink"
                  >
                    {copiedId === m.id ? <Check size={11} /> : <Copy size={11} />}
                    <span>{copiedId === m.id ? 'Copiado' : 'Copiar'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveAsNote(m)}
                    disabled={savedNoteIds.has(m.id)}
                    className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-accent-strong transition hover:bg-accent-soft disabled:opacity-70"
                  >
                    {savedNoteIds.has(m.id) ? <Check size={11} /> : <NotebookPen size={11} />}
                    <span>{savedNoteIds.has(m.id) ? 'Guardado en notas' : 'Guardar en notas'}</span>
                  </button>
                </div>
              </div>
            )
          )
        )}

        {loading && (
          <div className="flex items-center gap-2 rounded-2xl border border-line/50 bg-surface/60 px-3 py-2.5 text-xs text-muted">
            <Loader2 size={14} className="animate-spin text-accent-strong" />
            <span>Consultando tus apuntes…</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="space-y-2 rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-xs"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-red-400" />
              <p className="leading-relaxed text-ink">{error.message}</p>
            </div>
          </div>
        )}
      </div>

      {/* Pie limpio: cita seleccionada opcional + caja de consulta rápida */}
      <div className="border-t border-line/60 bg-surface/50 p-2.5">
        {attachedExcerpt ? (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-accent/40 bg-accent-soft/30 px-2.5 py-1 text-[11px]">
            <span className="flex min-w-0 items-center gap-1.5 truncate text-ink">
              <Quote size={11} className="shrink-0 text-accent-strong" />
              <span className="truncate italic">«{attachedExcerpt}»</span>
            </span>
            <button
              type="button"
              onClick={() => setAttachedExcerpt('')}
              aria-label="Quitar fragmento"
              className="text-muted hover:text-ink"
            >
              <X size={12} />
            </button>
          </div>
        ) : liveSelection ? (
          <button
            type="button"
            onClick={() => setAttachedExcerpt(liveSelection)}
            className="mb-2 flex w-full items-center gap-1.5 truncate rounded-lg border border-dashed border-accent/50 bg-accent-soft/20 px-2.5 py-1 text-left text-[11px] text-accent-strong transition hover:bg-accent-soft/40"
          >
            <Quote size={11} className="shrink-0" />
            <span className="truncate">Preguntar sobre selección: «{liveSelection}»</span>
          </button>
        ) : null}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
          className="flex items-end gap-1.5 rounded-xl border border-line bg-surface-strong px-2.5 py-1.5 focus-within:border-accent"
        >
          <textarea
            ref={inputRef}
            value={draft}
            rows={1}
            data-autofocus
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void send()
              }
            }}
            placeholder="Pregunta una duda o responde aquí…"
            aria-label="Escribir consulta al asistente"
            className="max-h-28 min-h-6 flex-1 resize-none bg-transparent py-0.5 text-xs text-ink outline-none"
          />
          <button
            type="submit"
            disabled={loading || !draft.trim()}
            aria-label="Enviar consulta"
            title="Enviar (Intro)"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent text-bg transition hover:opacity-90 disabled:opacity-35"
          >
            <ArrowUp size={14} />
          </button>
        </form>
      </div>
    </div>
  )
}

/**
 * Cajón lateral ligero (sin oscurecer agresivamente toda la pantalla) para consultar la IA
 * mientras lees tus notas en pantallas donde no hay panel lateral fijo.
 */
export function AiAssistantDrawer({
  open,
  onClose,
  source
}: {
  open: boolean
  onClose: () => void
  source: AiContextSource | null
}): React.JSX.Element | null {
  const drawerRef = useRef<HTMLDivElement>(null)
  useDialogA11y(open, onClose, drawerRef)

  if (!open || !source) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <aside
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Asistente de estudio"
        tabIndex={-1}
        className="flex h-full w-full max-w-md flex-col border-l border-line bg-surface-strong shadow-2xl outline-none"
      >
        <AiAssistantPanel source={source} onClose={onClose} showHeader />
      </aside>
    </div>,
    document.body
  )
}
