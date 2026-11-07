import { useMemo, useState } from 'react'
import { Pin, Plus, Search, StickyNote, X } from 'lucide-react'
import { useData } from '../context/DataContext'
import NoteEditor from '../components/notes/NoteEditor'
import { getNoteDisplay, sortNotes } from '../lib/notes'

interface NotesPageProps {
  initialNoteId?: string | null
  initialSubjectFilter?: string | null
}

export default function NotesPage({
  initialNoteId = null,
  initialSubjectFilter = null
}: NotesPageProps): React.JSX.Element {
  const { notes, subjects, addNote, updateNote, deleteNote } = useData()
  const [selectedId, setSelectedId] = useState<string | null>(initialNoteId)
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null)
  const [filter, setFilter] = useState<string>(initialSubjectFilter ?? 'all') // 'all' | 'none' | subjectId
  const [query, setQuery] = useState('')

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = notes
      .filter((n) =>
        filter === 'all' ? true : filter === 'none' ? !n.subjectId : n.subjectId === filter
      )
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q))
    return sortNotes(filtered)
  }, [notes, filter, query])

  const current =
    (selectedId ? notes.find((n) => n.id === selectedId) : undefined) ?? visible[0] ?? null
  const activeId = current?.id ?? null

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects])
  const subjectOf = (id: string | null): (typeof subjects)[number] | undefined =>
    id ? subjectMap.get(id) : undefined

  const create = (): void => {
    const n = addNote(filter !== 'all' && filter !== 'none' ? filter : null)
    setSelectedId(n.id)
    setJustCreatedId(n.id)
  }

  const remove = (): void => {
    if (!current) return
    const { heading } = getNoteDisplay(current)
    if (confirm(`¿Eliminar la nota "${heading}"?`)) {
      const idx = visible.findIndex((x) => x.id === current.id)
      const nextNote = visible[idx + 1] ?? visible[idx - 1] ?? null
      deleteNote(current.id)
      setSelectedId(nextNote?.id ?? null)
    }
  }

  return (
    <div className="flex h-full flex-col gap-4 pb-4 md:flex-row">
      {/* Columna izquierda: listado y filtros */}
      <section className="glass flex max-h-64 w-full shrink-0 flex-col gap-3 p-4 md:max-h-none md:w-60 lg:w-72">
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
          className="rounded-lg border border-line bg-surface-strong px-2 py-1.5 text-sm outline-none focus:border-accent"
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
          {visible.map((n) => {
            const s = subjectOf(n.subjectId)
            const { heading, preview, isUntitled } = getNoteDisplay(n)
            const isSelected = n.id === activeId
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(n.id)}
                  aria-current={isSelected ? 'true' : undefined}
                  className={`w-full rounded-xl px-3 py-2.5 text-left transition ${
                    isSelected ? 'bg-accent-soft shadow-2xs' : 'hover:bg-accent-soft/50'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {n.pinned && (
                      <Pin size={12} className="shrink-0 fill-current text-accent-strong" />
                    )}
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
                    {s && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ background: s.color }}
                      />
                    )}
                    <span className="truncate">{s?.name ?? 'General'}</span>
                    <span>·</span>
                    <span className="shrink-0">
                      {new Date(n.updatedAt).toLocaleDateString('es-ES', {
                        day: 'numeric',
                        month: 'short'
                      })}
                    </span>
                  </p>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      {/* Panel derecho: editor limpio y directo */}
      <section className="glass flex min-h-80 min-w-0 flex-1 flex-col p-5">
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
            onUpdate={(patch) => updateNote(current.id, patch)}
            onDelete={remove}
          />
        )}
      </section>
    </div>
  )
}
