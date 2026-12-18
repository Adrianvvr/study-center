import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BookOpen,
  Bell,
  CalendarDays,
  FileText,
  GraduationCap,
  ListChecks,
  Moon,
  NotebookPen,
  Play,
  Pause,
  Plus,
  Search,
  Maximize2,
  Timer,
  type LucideIcon
} from 'lucide-react'
import type { PdfDocMeta } from '../../shared/types'
import { useDataActions, useNotes, useReminders, useSubjects } from '../../context/DataContext'
import { usePomodoro } from '../../context/PomodoroContext'
import { useSettings } from '../../context/SettingsContext'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import { listAllDocs } from '../../lib/pdfStore'
import { getNoteDisplay } from '../../lib/notes'
import { NAV_ITEMS, type PageId } from '../../lib/nav'
import type { DetailTab } from '../subjects/SubjectDetail'

export interface SubjectOpenOpts {
  tab?: DetailTab
  docId?: string
  noteId?: string
}

interface Item {
  id: string
  group: string
  label: string
  hint?: string
  searchKey: string
  icon: LucideIcon
  /** Se muestra aunque no se haya escrito nada */
  showEmpty?: boolean
  run: () => void
}

const norm = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

interface CommandPaletteProps {
  open: boolean
  onClose: () => void
  onNavigate: (p: PageId) => void
  onOpenSubject: (subjectId: string, opts?: SubjectOpenOpts) => void
  onOpenNotes: (opts?: { noteId?: string; subjectId?: string }) => void
  onToggleReminders: () => void
  onTogglePomodoroPanel: () => void
  onToggleFocus: () => void
}

/** Contenido interno: solo se monta cuando el buscador está abierto (cero coste en reposo). */
function CommandPaletteDialog({
  onClose,
  onNavigate,
  onOpenSubject,
  onOpenNotes,
  onToggleReminders,
  onTogglePomodoroPanel,
  onToggleFocus
}: Omit<CommandPaletteProps, 'open'>): React.JSX.Element {
  const subjects = useSubjects()
  const notes = useNotes()
  const reminders = useReminders()
  const { addNote } = useDataActions()
  const pomo = usePomodoro()
  const { toggleTheme } = useSettings()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [docs, setDocs] = useState<PdfDocMeta[]>([])
  const panelRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  useDialogA11y(true, onClose, panelRef)

  useEffect(() => {
    let cancelled = false
    listAllDocs()
      .then((d) => !cancelled && setDocs(d))
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const items = useMemo<Item[]>(() => {
    const close = (fn: () => void) => (): void => {
      onClose()
      fn()
    }
    const push = (
      list: Item[],
      item: Omit<Item, 'searchKey'>
    ): void => {
      list.push({
        ...item,
        searchKey: norm(item.hint ? `${item.label} ${item.hint}` : item.label)
      })
    }
    const subjectName = new Map(subjects.map((s) => [s.id, s.name]))
    const list: Item[] = []

    push(list, {
      id: 'a-pomo',
      group: 'Acciones',
      label: pomo.running ? 'Pausar Pomodoro' : 'Iniciar Pomodoro',
      icon: pomo.running ? Pause : Play,
      showEmpty: true,
      run: close(() => (pomo.running ? pomo.pause() : pomo.start()))
    })
    push(list, {
      id: 'a-pomo-panel',
      group: 'Acciones',
      label: 'Abrir panel rápido de Pomodoro',
      hint: 'Sin salir',
      icon: Timer,
      showEmpty: pomo.running,
      run: close(onTogglePomodoroPanel)
    })
    push(list, {
      id: 'a-note',
      group: 'Acciones',
      label: 'Nueva nota rápida',
      icon: Plus,
      showEmpty: true,
      run: close(() => onOpenNotes({ noteId: addNote(null).id }))
    })
    push(list, {
      id: 'a-rem',
      group: 'Acciones',
      label: 'Abrir recordatorios',
      icon: Bell,
      run: close(onToggleReminders)
    })
    push(list, {
      id: 'a-focus',
      group: 'Acciones',
      label: 'Modo concentración',
      icon: Maximize2,
      run: close(onToggleFocus)
    })
    push(list, {
      id: 'a-theme',
      group: 'Acciones',
      label: 'Cambiar tema claro / oscuro',
      icon: Moon,
      run: close(toggleTheme)
    })
    for (const n of NAV_ITEMS) {
      push(list, {
        id: `p-${n.id}`,
        group: 'Ir a',
        label: n.label,
        icon: n.icon,
        run: close(() => onNavigate(n.id))
      })
    }

    for (const s of subjects) {
      push(list, {
        id: `s-${s.id}`,
        group: 'Asignaturas',
        label: s.name,
        hint: `${s.progress}%`,
        icon: BookOpen,
        showEmpty: true,
        run: close(() => onOpenSubject(s.id))
      })
      push(list, {
        id: `sp-${s.id}`,
        group: 'Acciones',
        label: `Estudiar «${s.name}» con Pomodoro`,
        icon: Play,
        run: close(() => {
          pomo.setSubjectId(s.id)
          if (pomo.phase !== 'study') pomo.setPhase('study')
          pomo.start()
        })
      })
      for (const t of s.topics) {
        push(list, {
          id: `t-${t.id}`,
          group: 'Temario',
          label: t.title,
          hint: s.name,
          icon: ListChecks,
          run: close(() => onOpenSubject(s.id, { tab: 'topics' }))
        })
      }
    }
    for (const d of docs) {
      const sid = d.subjectId
      if (!subjectName.has(sid)) continue
      push(list, {
        id: `d-${d.id}`,
        group: 'PDFs',
        label: d.name,
        hint: subjectName.get(sid),
        icon: FileText,
        run: close(() => onOpenSubject(sid, { tab: 'docs', docId: d.id }))
      })
    }
    for (const n of notes) {
      const { heading } = getNoteDisplay(n)
      push(list, {
        id: `n-${n.id}`,
        group: 'Notas',
        label: heading,
        hint: n.subjectId ? subjectName.get(n.subjectId) : 'General',
        icon: NotebookPen,
        run: close(() => onOpenNotes({ noteId: n.id }))
      })
    }
    for (const r of reminders) {
      push(list, {
        id: `r-${r.id}`,
        group: r.isExam ? 'Exámenes' : 'Recordatorios',
        label: r.title,
        hint: r.date ?? undefined,
        icon: r.isExam ? GraduationCap : CalendarDays,
        run: close(() => onNavigate('agenda'))
      })
    }
    return list
  }, [
    subjects,
    notes,
    reminders,
    docs,
    pomo,
    addNote,
    onClose,
    onNavigate,
    onOpenSubject,
    onOpenNotes,
    onToggleReminders,
    onTogglePomodoroPanel,
    onToggleFocus,
    toggleTheme
  ])

  const results = useMemo(() => {
    const q = norm(query.trim())
    if (!q) return items.filter((i) => i.showEmpty)
    const perGroup = new Map<string, number>()
    const out: Item[] = []
    for (const i of items) {
      if (!i.searchKey.includes(q)) continue
      const c = perGroup.get(i.group) ?? 0
      if (c >= 6) continue
      perGroup.set(i.group, c + 1)
      out.push(i)
    }
    return out
  }, [items, query])

  const safeActive = Math.min(active, Math.max(0, results.length - 1))

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-idx="${safeActive}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [safeActive])

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((safeActive + 1) % Math.max(1, results.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((safeActive - 1 + results.length) % Math.max(1, results.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      results[safeActive]?.run()
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/50 p-4 pt-[calc(12vh+env(safe-area-inset-top,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))] backdrop-blur-sm"
    >
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Buscar y acciones rápidas"
        tabIndex={-1}
        initial={{ scale: 0.97, y: -8 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.97, y: -8 }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
        className="glass flex max-h-[70dvh] w-full max-w-xl flex-col overflow-hidden bg-surface-strong shadow-2xl outline-none"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Search size={17} className="text-muted" />
          <input
            data-autofocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            placeholder="Busca asignaturas, PDFs, notas, temas, exámenes o acciones…"
            aria-label="Buscar"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-list"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          <kbd className="rounded bg-line/50 px-1.5 py-0.5 text-[10px] font-semibold text-muted">
            Esc
          </kbd>
        </div>
        <ul id="cmd-list" ref={listRef} role="listbox" className="overflow-y-auto p-2">
          {results.length === 0 && (
            <li className="px-3 py-8 text-center text-xs text-muted">
              Nada coincide con «{query}»
            </li>
          )}
          {results.map((it, idx) => {
            const showGroup = idx === 0 || results[idx - 1].group !== it.group
            const Icon = it.icon
            return (
              <li key={it.id} role="presentation">
                {showGroup && (
                  <p className="px-3 pt-2 pb-1 text-[10px] font-semibold tracking-wide text-muted uppercase">
                    {it.group}
                  </p>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={idx === safeActive}
                  data-idx={idx}
                  onMouseMove={() => setActive(idx)}
                  onClick={it.run}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition ${
                    idx === safeActive ? 'bg-accent-soft text-accent-strong' : 'text-ink'
                  }`}
                >
                  <Icon size={16} className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{it.label}</span>
                  {it.hint && (
                    <span className="max-w-40 shrink-0 truncate text-xs text-muted">
                      {it.hint}
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      </motion.div>
    </motion.div>
  )
}

/** Buscador global y acciones rápidas (Ctrl+K). */
const CommandPalette = memo(function CommandPalette({
  open,
  ...rest
}: CommandPaletteProps): React.JSX.Element {
  return <AnimatePresence>{open && <CommandPaletteDialog {...rest} />}</AnimatePresence>
})

export default CommandPalette
