import { useMemo, useState } from 'react'
import { Plus, StickyNote, Trash2 } from 'lucide-react'
import { useData } from '../../context/DataContext'

/**
 * Notas de una asignatura. Son las MISMAS notas de la sección «Notas»
 * (filtradas por asignatura): lo que se edite aquí aparece allí y viceversa.
 */
export default function SubjectNotes({ subjectId }: { subjectId: string }): React.JSX.Element {
  const { notes, addNote, updateNote, deleteNote } = useData()
  const [openId, setOpenId] = useState<string | null>(null)

  const list = useMemo(
    () =>
      notes
        .filter((n) => n.subjectId === subjectId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [notes, subjectId]
  )

  const create = (): void => setOpenId(addNote(subjectId).id)

  const remove = (id: string, title: string): void => {
    if (!confirm(`¿Eliminar la nota "${title || 'Sin título'}"?`)) return
    deleteNote(id)
    if (openId === id) setOpenId(null)
  }

  return (
    <section className="glass space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-ink">Notas</h2>
          <p className="text-xs text-muted">
            Las mismas notas de la sección «Notas», vinculadas a esta asignatura.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-strong">
            {list.length} {list.length === 1 ? 'nota' : 'notas'}
          </span>
          <button
            type="button"
            onClick={create}
            className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-sm font-medium text-bg transition hover:opacity-90"
          >
            <Plus size={16} /> Nueva nota
          </button>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
          <StickyNote size={24} className="mx-auto mb-1 text-muted opacity-50" />
          No hay notas para esta asignatura. Crea una con «Nueva nota» ✍️
        </div>
      ) : (
        <ul className="space-y-2">
          {list.map((n) => {
            const open = openId === n.id
            return (
              <li key={n.id} className="group rounded-xl border border-line bg-surface-strong/70 p-2.5">
                <div className="flex items-center gap-2">
                  <input
                    value={n.title}
                    onChange={(e) => updateNote(n.id, { title: e.target.value })}
                    onFocus={() => setOpenId(n.id)}
                    placeholder="Título"
                    aria-label="Título de la nota"
                    className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none"
                  />
                  <span className="hidden text-[10px] text-muted sm:inline">
                    {new Date(n.updatedAt).toLocaleDateString('es-ES', {
                      day: 'numeric',
                      month: 'short'
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => remove(n.id, n.title)}
                    aria-label="Eliminar nota"
                    className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                {open ? (
                  <textarea
                    value={n.content}
                    onChange={(e) => updateNote(n.id, { content: e.target.value })}
                    placeholder="Escribe en Markdown…"
                    rows={5}
                    className="mt-2 w-full resize-y rounded-lg bg-transparent font-mono text-sm leading-relaxed outline-none select-text"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setOpenId(n.id)}
                    className="mt-1 block w-full truncate text-left text-xs text-muted"
                  >
                    {n.content.trim() || 'Nota vacía'}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
