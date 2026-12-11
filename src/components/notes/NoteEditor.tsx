import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Bold,
  ChevronUp,
  ExternalLink,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Pin,
  Sparkles,
  Trash2,
  Underline
} from 'lucide-react'
import type { Note } from '../../shared/types'
import type { FullSubject } from '../../lib/subjects'
import { countWords, extractPlainText, noteInitialHtml, sanitizeNoteHtml } from '../../lib/notes'
import { AiAssistantDrawer, type AiContextSource } from '../ai/AiAssistantPanel'

interface FormatState {
  bold: boolean
  italic: boolean
  underline: boolean
  heading: boolean
  ul: boolean
  ol: boolean
}

const EMPTY_FORMATS: FormatState = {
  bold: false,
  italic: false,
  underline: false,
  heading: false,
  ul: false,
  ol: false
}

interface NoteEditorProps {
  note: Note
  subjects?: FullSubject[]
  showSubjectSelector?: boolean
  compact?: boolean
  autoFocusBody?: boolean
  onUpdate: (
    patch: Partial<Pick<Note, 'title' | 'content' | 'contentHtml' | 'subjectId' | 'pinned'>>
  ) => void
  onDelete: () => void
  onOpenFull?: () => void
  onCollapse?: () => void
}

function placeCaretAtEnd(el: HTMLElement): void {
  el.focus()
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  range.selectNodeContents(el)
  range.collapse(false)
  sel.removeAllRanges()
  sel.addRange(range)
}

/**
 * Editor de notas unificado, accesible y visual (sin sintaxis Markdown).
 * Se comparte entre la pestaña principal «Notas» y las notas dentro de cada asignatura.
 */
export default function NoteEditor({
  note,
  subjects = [],
  showSubjectSelector = false,
  compact = false,
  autoFocusBody = false,
  onUpdate,
  onDelete,
  onOpenFull,
  onCollapse
}: NoteEditorProps): React.JSX.Element {
  const editorRef = useRef<HTMLDivElement>(null)
  const loadedNoteIdRef = useRef<string | null>(null)
  const lastHtmlRef = useRef<string>('')
  const bodyDirtyRef = useRef(false)
  const bodyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onUpdateRef = useRef(onUpdate)
  useEffect(() => {
    onUpdateRef.current = onUpdate
  }, [onUpdate])
  const [formats, setFormats] = useState<FormatState>(EMPTY_FORMATS)
  const [aiOpen, setAiOpen] = useState(false)

  const syncActiveFormats = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const sel = window.getSelection()
    const anchor = sel?.anchorNode ?? null
    const inside = el === document.activeElement || (anchor !== null && el.contains(anchor))

    if (!inside) {
      setFormats((prev) =>
        prev.bold || prev.italic || prev.underline || prev.heading || prev.ul || prev.ol
          ? EMPTY_FORMATS
          : prev
      )
      return
    }

    const anchorEl =
      anchor?.nodeType === Node.ELEMENT_NODE ? (anchor as HTMLElement) : anchor?.parentElement
    const inHeading = Boolean(anchorEl?.closest('h2, h3'))

    const next: FormatState = {
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
      heading: inHeading,
      ul: document.queryCommandState('insertUnorderedList'),
      ol: document.queryCommandState('insertOrderedList')
    }

    setFormats((prev) =>
      prev.bold === next.bold &&
      prev.italic === next.italic &&
      prev.underline === next.underline &&
      prev.heading === next.heading &&
      prev.ul === next.ul &&
      prev.ol === next.ol
        ? prev
        : next
    )
  }, [])

  // Cargar el contenido HTML solo al cambiar de nota (o actualización externa sin foco)
  useEffect(() => {
    const el = editorRef.current
    if (!el) return

    if (loadedNoteIdRef.current !== note.id) {
      const initial = noteInitialHtml(note)
      el.innerHTML = initial
      loadedNoteIdRef.current = note.id
      lastHtmlRef.current = initial
      if (autoFocusBody) {
        requestAnimationFrame(() => {
          if (editorRef.current) placeCaretAtEnd(editorRef.current)
        })
      }
      return
    }

    if (document.activeElement !== el) {
      const external = noteInitialHtml(note)
      if (external !== lastHtmlRef.current) {
        el.innerHTML = external
        lastHtmlRef.current = external
      }
    }
  }, [note, autoFocusBody])

  useEffect(() => {
    document.addEventListener('selectionchange', syncActiveFormats)
    return () => document.removeEventListener('selectionchange', syncActiveFormats)
  }, [syncActiveFormats])

  const flushBodyChange = useCallback(() => {
    if (bodyTimerRef.current !== null) {
      clearTimeout(bodyTimerRef.current)
      bodyTimerRef.current = null
    }
    if (!bodyDirtyRef.current) return
    bodyDirtyRef.current = false

    const el = editorRef.current
    if (!el) return

    const hasVisibleText = Boolean(el.textContent?.replace(/\u200B/g, '').trim())
    const hasList = Boolean(el.querySelector('ul, ol'))
    if (!hasVisibleText && !hasList && el.innerHTML !== '') {
      el.innerHTML = ''
    }

    const cleanHtml = sanitizeNoteHtml(el.innerHTML)
    const plainText = extractPlainText(el)
    if (cleanHtml === lastHtmlRef.current) return
    lastHtmlRef.current = cleanHtml
    onUpdateRef.current({ content: plainText, contentHtml: cleanHtml })
  }, [])

  const scheduleBodyChange = useCallback(() => {
    bodyDirtyRef.current = true
    if (bodyTimerRef.current !== null) clearTimeout(bodyTimerRef.current)
    bodyTimerRef.current = setTimeout(flushBodyChange, 120)
  }, [flushBodyChange])

  useEffect(() => {
    window.addEventListener('pagehide', flushBodyChange)
    window.addEventListener('beforeunload', flushBodyChange)
    return () => {
      window.removeEventListener('pagehide', flushBodyChange)
      window.removeEventListener('beforeunload', flushBodyChange)
      flushBodyChange()
    }
  }, [flushBodyChange])

  const runFormat = (action: () => void): void => {
    const el = editorRef.current
    if (!el) return
    const sel = window.getSelection()
    const anchor = sel?.anchorNode ?? null
    if (document.activeElement !== el && (!anchor || !el.contains(anchor))) {
      placeCaretAtEnd(el)
    }
    action()
    syncActiveFormats()
    bodyDirtyRef.current = true
    flushBodyChange()
  }

  const toggleHeading = (): void => {
    runFormat(() => {
      const sel = window.getSelection()
      const anchor = sel?.anchorNode ?? null
      const anchorEl =
        anchor?.nodeType === Node.ELEMENT_NODE ? (anchor as HTMLElement) : anchor?.parentElement
      const inHeading = Boolean(anchorEl?.closest('h2, h3'))
      document.execCommand('formatBlock', false, inHeading ? 'p' : 'h2')
    })
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>): void => {
    e.preventDefault()
    const plain = e.clipboardData.getData('text/plain')
    if (!plain) return
    document.execCommand('insertText', false, plain)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Tab') {
      const sel = window.getSelection()
      const anchor = sel?.anchorNode ?? null
      const anchorEl =
        anchor?.nodeType === Node.ELEMENT_NODE ? (anchor as HTMLElement) : anchor?.parentElement
      if (anchorEl?.closest('li')) {
        e.preventDefault()
        document.execCommand(e.shiftKey ? 'outdent' : 'indent')
        scheduleBodyChange()
      } else if (!e.shiftKey) {
        e.preventDefault()
        document.execCommand('insertText', false, '    ')
        scheduleBodyChange()
      }
    }
  }

  const words = useMemo(() => countWords(note.content), [note.content])
  const displayTitle = note.title === 'Nueva nota' ? '' : note.title

  const aiSource = useMemo<AiContextSource>(() => {
    const linkedSubject = note.subjectId
      ? subjects.find((s) => s.id === note.subjectId)?.name
      : undefined
    return {
      sourceType: 'note',
      sourceId: note.id,
      subjectId: note.subjectId,
      subjectName: linkedSubject,
      sourceTitle: displayTitle.trim() || 'Apunte actual',
      getText: () => (editorRef.current ? extractPlainText(editorRef.current) : note.content)
    }
  }, [note.id, note.subjectId, note.content, displayTitle, subjects])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      {/* Cabecera: Título + Asignatura + Acciones */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={displayTitle}
          onChange={(e) => onUpdate({ title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'ArrowDown') {
              e.preventDefault()
              if (editorRef.current) placeCaretAtEnd(editorRef.current)
            }
          }}
          placeholder="Título (opcional)"
          aria-label="Título de la nota"
          className={`-mx-1 min-w-36 flex-1 rounded-md bg-transparent px-1 font-semibold text-ink outline-none placeholder:text-muted/60 focus:bg-accent-soft/40 ${
            compact ? 'text-base' : 'text-xl'
          }`}
        />

        {showSubjectSelector && (
          <select
            value={note.subjectId ?? ''}
            onChange={(e) => onUpdate({ subjectId: e.target.value || null })}
            aria-label="Asignatura vinculada"
            className="rounded-lg border border-line bg-surface-strong px-2.5 py-1 text-xs text-ink outline-none focus:border-accent"
          >
            <option value="">Sin asignatura</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onUpdate({ pinned: !note.pinned })}
            aria-label={note.pinned ? 'Desfijar nota' : 'Fijar nota arriba'}
            aria-pressed={!!note.pinned}
            title={note.pinned ? 'Nota fijada (clic para desfijar)' : 'Fijar nota arriba'}
            className={`rounded-lg p-1.5 transition ${
              note.pinned
                ? 'bg-accent-soft text-accent-strong'
                : 'text-muted hover:bg-surface-strong hover:text-ink'
            }`}
          >
            <Pin size={15} className={note.pinned ? 'fill-current' : ''} />
          </button>

          {onOpenFull && (
            <button
              type="button"
              onClick={onOpenFull}
              aria-label="Abrir a tamaño completo en la pestaña Notas"
              title="Abrir a tamaño completo en la pestaña Notas"
              className="rounded-lg p-1.5 text-muted transition hover:bg-surface-strong hover:text-ink"
            >
              <ExternalLink size={15} />
            </button>
          )}

          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="Plegar nota"
              title="Plegar nota"
              className="rounded-lg p-1.5 text-muted transition hover:bg-surface-strong hover:text-ink"
            >
              <ChevronUp size={16} />
            </button>
          )}

          <button
            type="button"
            onClick={onDelete}
            aria-label="Eliminar nota"
            title="Eliminar nota"
            className="rounded-lg p-1.5 text-muted transition hover:bg-red-500/10 hover:text-red-400"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {/* Barra de formato sencilla y directa */}
      <div
        role="toolbar"
        aria-label="Formato de texto"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-line/70 bg-surface-strong/60 px-2 py-1"
      >
        <ToolbarBtn
          active={formats.heading}
          onClick={toggleHeading}
          title="Subtítulo de sección"
          label="Subtítulo"
        >
          <Heading2 size={15} />
          <span className="hidden text-[11px] font-medium sm:inline">Subtítulo</span>
        </ToolbarBtn>

        <span className="mx-0.5 h-4 w-px bg-line/70" />

        <ToolbarBtn
          active={formats.bold}
          onClick={() => runFormat(() => document.execCommand('bold'))}
          title="Negrita (Ctrl+B)"
          label="Negrita"
        >
          <Bold size={15} />
        </ToolbarBtn>

        <ToolbarBtn
          active={formats.italic}
          onClick={() => runFormat(() => document.execCommand('italic'))}
          title="Cursiva (Ctrl+I)"
          label="Cursiva"
        >
          <Italic size={15} />
        </ToolbarBtn>

        <ToolbarBtn
          active={formats.underline}
          onClick={() => runFormat(() => document.execCommand('underline'))}
          title="Subrayado (Ctrl+U)"
          label="Subrayado"
        >
          <Underline size={15} />
        </ToolbarBtn>

        <span className="mx-0.5 h-4 w-px bg-line/70" />

        <ToolbarBtn
          active={formats.ul}
          onClick={() => runFormat(() => document.execCommand('insertUnorderedList'))}
          title="Lista con puntos"
          label="Lista con puntos"
        >
          <List size={15} />
          <span className="hidden text-[11px] font-medium sm:inline">Lista</span>
        </ToolbarBtn>

        <ToolbarBtn
          active={formats.ol}
          onClick={() => runFormat(() => document.execCommand('insertOrderedList'))}
          title="Lista numerada"
          label="Lista numerada"
        >
          <ListOrdered size={15} />
        </ToolbarBtn>

        <button
          type="button"
          onClick={() => {
            flushBodyChange()
            setAiOpen(true)
          }}
          disabled={words < 3}
          title={
            words < 3
              ? 'Escribe unas palabras para poder consultar al asistente'
              : 'Consultas rápidas, ideas clave o preguntas de comprensión sobre este apunte'
          }
          className="ml-auto flex items-center gap-1.5 rounded-lg bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg disabled:opacity-45"
        >
          <Sparkles size={13} />
          <span>Asistente IA</span>
        </button>
      </div>

      {/* Área de escritura normal y directa */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Contenido de la nota"
        spellCheck
        data-placeholder="Escribe aquí tus apuntes, ideas o recordatorios…"
        onInput={scheduleBodyChange}
        onBlur={flushBodyChange}
        onPaste={handlePaste}
        onKeyDown={handleKeyDown}
        className={`note-rich flex-1 overflow-y-auto rounded-xl px-1 py-1 text-sm text-ink outline-none focus-visible:ring-1 focus-visible:ring-accent/60 sm:text-[15px] ${
          compact ? 'min-h-36 max-h-96 bg-bg/20 px-3 py-2.5' : 'min-h-0'
        }`}
      />

      {/* Pie discreto */}
      <footer className="flex items-center justify-between border-t border-line/50 pt-2 text-[11px] text-muted">
        <span>
          {words} {words === 1 ? 'palabra' : 'palabras'}
          {words > 0 ? ` · ~${Math.max(1, Math.ceil(words / 200))} min lectura` : ''}
        </span>
        <span>
          Guardado automático ·{' '}
          {new Date(note.updatedAt).toLocaleDateString('es-ES', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit'
          })}
        </span>
      </footer>

      <AiAssistantDrawer open={aiOpen} onClose={() => setAiOpen(false)} source={aiSource} />
    </div>
  )
}

function ToolbarBtn({
  active,
  onClick,
  title,
  label,
  children
}: {
  active: boolean
  onClick: () => void
  title: string
  label: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      title={title}
      aria-label={label}
      aria-pressed={active}
      className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${
        active
          ? 'bg-accent text-bg font-semibold shadow-2xs'
          : 'text-muted hover:bg-surface hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}
