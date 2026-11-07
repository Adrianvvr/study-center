import { useMemo, useState } from 'react'
import { ExternalLink, Pin, Plus, StickyNote, Trash2 } from 'lucide-react'
import type { Note } from '../../shared/types'
import { useData } from '../../context/DataContext'
import NoteEditor from '../notes/NoteEditor'
import { getNoteDisplay, sortNotes } from '../../lib/notes'

interface SubjectNotesProps {
  subjectId: string
  initialOpenNoteId?: string | null
  onOpenInNotes?: (noteId?: string) => void
}

/**
 * Notas de una asignatura. Son exactamente las mismas notas de la pestaña «Notas»
 * (filtradas por asignatura) y usan el mismo editor visual sencillo.
 */
export default function SubjectNotes({
  subjectId,
  initialOpenNoteId = null,
  onOpenInNotes
}: SubjectNotesProps): React.JSX.Element {
  const { notes, addNote, updateNote, deleteNote } = useData()
  const [openId, setOpenId] = useState<string | null>(initialOpenNoteId)
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null)
  const [quickText, setQuickText] = useState('')

  const list = useMemo(
    () => sortNotes(notes.filter((n) => n.subjectId === subjectId)),
    [notes, subjectId]
  )

  const createBlankNote = (): void => {
    const n = addNote(subjectId)
    setOpenId(n.id)
    setJustCreatedId(n.id)
  }

  const submitQuickNote = (e: React.FormEvent): void => {
    e.preventDefault()
    const text = quickText.trim()
    if (!text) return
    addNote(subjectId, { content: text })
    setQuickText('')
  }

  const remove = (note: Note): void => {
    const { heading } = getNoteDisplay(note)
    if (!confirm(`¿Eliminar la nota "${heading}"?`)) return
    deleteNote(note.id)
    if (openId === note.id) setOpenId(null)
  }

  return (
    <section className="glass space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-ink">Notas</h2>
          <p className="text-xs text-muted">
            Tus apuntes y anotaciones rápidas, sincronizados con la pestaña «Notas».
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-strong">
            {list.length} {list.length === 1 ? 'nota' : 'notas'}
          </span>
          {onOpenInNotes && list.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenInNotes(openId ?? undefined)}
              title="Ver todas las notas de esta asignatura en la pestaña Notas"
              className="flex items-center gap-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted transition hover:bg-surface-strong hover:text-ink"
            >
              <ExternalLink size={13} /> Ver en Notas
            </button>
          )}
          <button
            type="button"
            onClick={createBlankNote}
            className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-bg transition hover:opacity-90 sm:text-sm"
          >
            <Plus size={16} /> Nueva nota
          </button>
        </div>
      </div>

      {/* Captura rápida de 1 línea */}
      <form onSubmit={submitQuickNote} className="flex gap-2">
        <input
          value={quickText}
          onChange={(e) => setQuickText(e.target.value)}
          placeholder="Apunte rápido (ej. Entra hasta la página 45, preguntar duda del tema 3…) y pulsa Intro"
          aria-label="Escribir apunte rápido"
          className="min-w-0 flex-1 rounded-xl border border-line bg-surface-strong px-3.5 py-2 text-xs text-ink outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={!quickText.trim()}
          className="flex items-center gap-1 rounded-xl bg-accent-soft px-3.5 py-2 text-xs font-semibold text-accent-strong transition hover:bg-accent hover:text-bg disabled:opacity-45"
        >
          <Plus size={14} /> Añadir
        </button>
      </form>

      {list.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
          <StickyNote size={24} className="mx-auto mb-1.5 text-muted opacity-50" />
          Aún no hay notas en esta asignatura. Escribe un apunte rápido arriba o pulsa «Nueva nota».
        </div>
      ) : (
        <ul className="space-y-2.5">
          {list.map((n) => {
            const isOpen = openId === n.id
            const { heading, preview, isUntitled } = getNoteDisplay(n)

            if (isOpen) {
              return (
                <li
                  key={n.id}
                  className="rounded-2xl border border-accent/60 bg-surface-strong/90 p-4 shadow-sm"
                >
                  <NoteEditor
                    note={n}
                    compact
                    autoFocusBody={justCreatedId === n.id}
                    onUpdate={(patch) => updateNote(n.id, patch)}
                    onDelete={() => remove(n)}
                    onOpenFull={onOpenInNotes ? () => onOpenInNotes(n.id) : undefined}
                    onCollapse={() => setOpenId(null)}
                  />
                </li>
              )
            }

            return (
              <li
                key={n.id}
                role="button"
                tabIndex={0}
                aria-label={`Abrir nota ${heading}`}
                onClick={() => setOpenId(n.id)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setOpenId(n.id)
                  }
                }}
                className="group cursor-pointer rounded-xl border border-line bg-surface-strong/70 p-3 transition hover:border-accent/60 hover:bg-surface-strong"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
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
                    {preview && (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">
                        {preview}
                      </p>
                    )}
                  </div>

                  <div
                    className="flex shrink-0 items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="mr-1 hidden text-[10px] text-muted sm:inline">
                      {new Date(n.updatedAt).toLocaleDateString('es-ES', {
                        day: 'numeric',
                        month: 'short'
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateNote(n.id, { pinned: !n.pinned })}
                      aria-label={n.pinned ? 'Desfijar nota' : 'Fijar nota'}
                      aria-pressed={!!n.pinned}
                      title={n.pinned ? 'Desfijar nota' : 'Fijar arriba'}
                      className={`rounded-lg p-1 transition ${
                        n.pinned
                          ? 'text-accent-strong'
                          : 'text-muted opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-accent-soft hover:text-ink focus-visible:opacity-100'
                      }`}
                    >
                      <Pin size={13} className={n.pinned ? 'fill-current' : ''} />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(n)}
                      aria-label="Eliminar nota"
                      title="Eliminar nota"
                      className="rounded-lg p-1 text-muted transition hover:bg-red-500/10 hover:text-red-400"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
