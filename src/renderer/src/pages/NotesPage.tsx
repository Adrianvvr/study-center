import { useMemo, useState } from 'react'
import { Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useData } from '../context/DataContext'

export default function NotesPage(): React.JSX.Element {
  const { notes, subjects, addNote, updateNote, deleteNote } = useData()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filter, setFilter] = useState<string>('all') // 'all' | 'none' | subjectId
  const [query, setQuery] = useState('')
  const [preview, setPreview] = useState(false)

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return notes
      .filter((n) =>
        filter === 'all' ? true : filter === 'none' ? !n.subjectId : n.subjectId === filter
      )
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [notes, filter, query])

  const current = notes.find((n) => n.id === selectedId) ?? null
  const subjectOf = (id: string | null): (typeof subjects)[number] | undefined =>
    subjects.find((s) => s.id === id)

  const create = (): void => {
    const n = addNote(filter !== 'all' && filter !== 'none' ? filter : null)
    setSelectedId(n.id)
    setPreview(false)
  }

  const remove = (): void => {
    if (current && confirm(`¿Eliminar la nota "${current.title}"?`)) {
      deleteNote(current.id)
      setSelectedId(null)
    }
  }

  return (
    <div className="flex h-full flex-col gap-4 pb-4 md:flex-row">
      {/* Lista */}
      <section className="glass flex max-h-60 w-full shrink-0 flex-col gap-3 p-4 md:max-h-none md:w-56 lg:w-72">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold">Notas</h1>
          <button
            onClick={create}
            aria-label="Nueva nota"
            className="rounded-lg bg-accent p-1.5 text-bg transition hover:scale-105"
          >
            <Plus size={16} />
          </button>
        </div>

        <div className="relative">
          <Search size={14} className="absolute top-2.5 left-2.5 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar…"
            className="w-full rounded-lg border border-line bg-surface-strong py-1.5 pr-2 pl-8 text-sm outline-none focus:border-accent"
          />
        </div>

        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-line bg-surface-strong px-2 py-1.5 text-sm outline-none"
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
            <li className="py-4 text-center text-xs text-muted">Sin notas</li>
          )}
          {visible.map((n) => {
            const s = subjectOf(n.subjectId)
            return (
              <li key={n.id}>
                <button
                  onClick={() => setSelectedId(n.id)}
                  className={`w-full rounded-xl px-3 py-2 text-left transition ${
                    n.id === selectedId ? 'bg-accent-soft' : 'hover:bg-accent-soft/50'
                  }`}
                >
                  <p className="truncate text-sm font-medium">{n.title || 'Sin título'}</p>
                  <p className="flex items-center gap-1.5 truncate text-xs text-muted">
                    {s && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ background: s.color }}
                      />
                    )}
                    {s?.name ?? 'Sin asignatura'} ·{' '}
                    {new Date(n.updatedAt).toLocaleDateString('es-ES', {
                      day: 'numeric',
                      month: 'short'
                    })}
                  </p>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      {/* Editor */}
      <section className="glass flex min-h-80 min-w-0 flex-1 flex-col gap-3 p-5">
        {!current ? (
          <div className="flex h-full items-center justify-center text-sm text-muted">
            Selecciona o crea una nota ✍️
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <input
                value={current.title}
                onChange={(e) => updateNote(current.id, { title: e.target.value })}
                placeholder="Título"
                aria-label="Título de la nota"
                className="min-w-0 flex-1 bg-transparent text-xl font-semibold outline-none"
              />
              <select
                value={current.subjectId ?? ''}
                onChange={(e) => updateNote(current.id, { subjectId: e.target.value || null })}
                aria-label="Asignatura"
                className="rounded-lg border border-line bg-surface-strong px-2 py-1 text-sm outline-none"
              >
                <option value="">Sin asignatura</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button
                onClick={() => setPreview((p) => !p)}
                className="flex items-center gap-1 rounded-lg bg-accent-soft px-3 py-1.5 text-sm text-accent-strong"
              >
                {preview ? <Pencil size={14} /> : <Eye size={14} />}
                {preview ? 'Editar' : 'Vista previa'}
              </button>
              <button
                onClick={remove}
                aria-label="Eliminar nota"
                className="text-muted transition hover:text-ink"
              >
                <Trash2 size={16} />
              </button>
            </div>

            {preview ? (
              <article className="markdown flex-1 overflow-y-auto">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {current.content || '*Nota vacía*'}
                </ReactMarkdown>
              </article>
            ) : (
              <textarea
                value={current.content}
                onChange={(e) => updateNote(current.id, { content: e.target.value })}
                placeholder="Escribe en Markdown: # Título, **negrita**, - listas, tablas…"
                spellCheck
                className="flex-1 resize-none bg-transparent font-mono text-sm leading-relaxed outline-none select-text"
              />
            )}
          </>
        )}
      </section>
    </div>
  )
}
