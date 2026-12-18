import { memo, useCallback, useMemo, useState } from 'react'
import { ArrowLeft, Pin, Plus, Search, StickyNote, X } from 'lucide-react'
import type { Note } from '../shared/types'
import type { FullSubject } from '../lib/subjects'
import { useDataActions, useNotes, useSubjects } from '../context/DataContext'
import NoteEditor from '../components/notes/NoteEditor'
import { getNoteDisplay, sortNotes } from '../lib/notes'
import { formatDayMonth } from '../lib/dates'
import { useBackHandler } from '../lib/backHandler'

interface NotesPageProps {
  initialNoteId?: string | null
  initialSubjectFilter?: string | null
}

const NoteListItem = memo(function NoteListItem({
  note,
  subject,
  isSelected,
  onSelect
}: {
  note: Note
  subject?: FullSubject
  isSelected: boolean
  onSelect: (id: string) => void
}): React.JSX.Element {
  const { heading, preview, isUntitled } = getNoteDisplay(note)
  return (
    <li className="cv-row">
      <button
        type="button"
        onClick={() => onSelect(note.id)}
        aria-current={isSelected ? 'true' : undefined}
        className={`w-full rounded-xl px-3 py-2.5 text-left transition ${
          isSelected ? 'bg-accent-soft shadow-2xs' : 'hover:bg-accent-soft/50'
        }`}
      >
        <div className="flex items-center gap-1.5">
          {note.pinned && <Pin size={12} className="shrink-0 fill-current text-accent-strong" />}
          <p
            className={`truncate text-sm font-medium ${
              isUntitled ? 'italic text-muted' : 'text-ink'
            }`}
          >
            {heading}
          </p>
        </div>

        {preview && <p className="mt-0.5 truncate text-xs text-muted/85">{preview}</p>}

        <p className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-muted">
          {subject && (
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ background: subject.color }}
            />
          )}
          <span className="truncate">{subject?.name ?? 'General'}</span>
          <span>·</span>
          <span className="shrink-0">{formatDayMonth(note.updatedAt)}</span>
        </p>
      </button>
    </li>
  )
})

export default function NotesPage({
  initialNoteId = null,
  initialSubjectFilter = null
}: NotesPageProps): React.JSX.Element {
  const notes = useNotes()
  const subjects = useSubjects()
  const { addNote, updateNote, deleteNote } = useDataActions()
  const [selectedId, setSelectedId] = useState<string | null>(initialNoteId)
  const [mobileEditorOpen, setMobileEditorOpen] = useState<boolean>(Boolean(initialNoteId))
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null)
  const [filter, setFilter] = useState<string>(initialSubjectFilter ?? 'all') // 'all' | 'none' | subjectId
  const [query, setQuery] = useState('')

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered: Note[] = []
    for (const n of notes) {
      if (filter === 'none') {
        if (n.subjectId) continue
      } else if (filter !== 'all' && n.subjectId !== filter) {
        continue
      }
      if (q && !n.title.toLowerCase().includes(q) && !n.content.toLowerCase().includes(q)) {
        continue
      }
      filtered.push(n)
    }
    return sortNotes(filtered)
  }, [notes, filter, query])

  const current =
    (selectedId ? notes.find((n) => n.id === selectedId) : undefined) ?? visible[0] ?? null
  const activeId = current?.id ?? null

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects])

  const create = useCallback((): void => {
    const n = addNote(filter !== 'all' && filter !== 'none' ? filter : null)
    setSelectedId(n.id)
    setJustCreatedId(n.id)
    setMobileEditorOpen(true)
  }, [addNote, filter])

  const remove = useCallback((): void => {
    if (!current) return
    const idx = visible.findIndex((x) => x.id === current.id)
    const nextNote = visible[idx + 1] ?? visible[idx - 1] ?? null
    deleteNote(current.id)
    setSelectedId(nextNote?.id ?? null)
    if (!nextNote) setMobileEditorOpen(false)
  }, [current, visible, deleteNote])

  const selectNote = useCallback((id: string): void => {
    setSelectedId(id)
    setMobileEditorOpen(true)
  }, [])

  const handleUpdateCurrent = useCallback(
    (patch: Parameters<typeof updateNote>[1]) => {
      if (activeId) updateNote(activeId, patch)
    },
    [activeId, updateNote]
  )

  const showMobileEditor = mobileEditorOpen && Boolean(current)

  useBackHandler(showMobileEditor, () => {
    setMobileEditorOpen(false)
    return true
  })

  return (
    <div className="flex h-full flex-col gap-3 pb-2 md:flex-row md:gap-4 md:pb-4">
      {/* Columna izquierda: listado y filtros */}
      <section
        className={`glass min-h-0 w-full flex-col gap-3 p-3.5 sm:p-4 md:flex md:w-64 md:shrink-0 lg:w-76 ${
          showMobileEditor ? 'hidden' : 'flex flex-1 md:flex-none'
        }`}
      >
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold">Notas</h1>
          <button
            type="button"
            onClick={create}
            aria-label="Nueva nota"
            title="Crear nueva nota"
            className="flex items-center gap-1 rounded-xl bg-accent px-2.5 py-1.5 text-xs font-semibold text-bg transition hover:opacity-90"
          >
            <Plus size={15} /> Nueva
          </button>
        </div>

        <div className="relative">
          <Search size={14} className="pointer-events-none absolute top-2.5 left-2.5 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar en tus notas…"
            aria-label="Buscar en tus notas"
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) {
                e.stopPropagation()
                setQuery('')
              }
            }}
            className="w-full rounded-lg border border-line bg-surface-strong py-1.5 pr-7 pl-8 text-sm outline-none focus:border-accent"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
              className="absolute top-2 right-2 text-muted hover:text-ink"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value)
            setSelectedId(null)
          }}
          aria-label="Filtrar por asignatura"
          className="w-full min-w-0 truncate rounded-lg border border-line bg-surface-strong px-2 py-1.5 text-sm outline-none focus:border-accent"
        >
          <option value="all">Todas las asignaturas</option>
          <option value="none">Sin asignatura</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <ul className="-mx-1 flex-1 space-y-1 overflow-y-auto px-1">
          {visible.length === 0 && (
            <li className="py-6 text-center text-xs text-muted">
              {query
                ? 'Ninguna nota coincide con la búsqueda'
                : 'Aún no hay notas aquí. Pulsa «Nueva» para crear una.'}
            </li>
          )}
          {visible.map((n) => (
            <NoteListItem
              key={n.id}
              note={n}
              subject={n.subjectId ? subjectMap.get(n.subjectId) : undefined}
              isSelected={n.id === activeId}
              onSelect={selectNote}
            />
          ))}
        </ul>
      </section>

      {/* Panel derecho: editor limpio y directo */}
      <section
        className={`glass min-h-80 min-w-0 flex-1 flex-col p-3.5 sm:p-5 md:flex ${
          showMobileEditor ? 'flex' : 'hidden'
        }`}
      >
        {current && (
          <div className="mb-2 flex items-center md:hidden">
            <button
              type="button"
              onClick={() => setMobileEditorOpen(false)}
              className="flex items-center gap-1.5 rounded-xl bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-strong"
            >
              <ArrowLeft size={14} /> Todas las notas
            </button>
          </div>
        )}
        {!current ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-sm text-muted">
            <StickyNote size={32} className="text-accent-strong opacity-60" />
            <div>
              <p className="font-medium text-ink">No hay ninguna nota seleccionada</p>
              <p className="mt-0.5 text-xs text-muted">
                Crea una nota para apuntar ideas, dudas o resúmenes de clase.
              </p>
            </div>
            <button
              type="button"
              onClick={create}
              className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-bg transition hover:opacity-90"
            >
              <Plus size={14} /> Crear primera nota
            </button>
          </div>
        ) : (
          <NoteEditor
            key={current.id}
            note={current}
            subjects={subjects}
            showSubjectSelector
            autoFocusBody={justCreatedId === current.id}
            onUpdate={handleUpdateCurrent}
            onDelete={remove}
          />
        )}
      </section>
    </div>
  )
}
