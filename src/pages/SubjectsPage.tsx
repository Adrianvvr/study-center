import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useData } from '../context/DataContext'
import SubjectDetail, { type DetailTab } from '../components/subjects/SubjectDetail'

const COLORS = ['#b8a4f0', '#f0a4c0', '#9fe0c4', '#9fcdf0', '#f0bfa0', '#f0e09f']

interface SubjectsPageProps {
  initialSubjectId?: string | null
  onOpenNotes?: (opts: { noteId?: string; subjectId?: string }) => void
}

export default function SubjectsPage({
  initialSubjectId = null,
  onOpenNotes
}: SubjectsPageProps): React.JSX.Element {
  const { subjects, notes, addSubject, deleteSubject } = useData()
  const [selectedState, setSelectedState] = useState<{
    subjectId: string
    tab?: DetailTab
    noteId?: string | null
    docId?: string | null
  } | null>(() => (initialSubjectId ? { subjectId: initialSubjectId } : null))
  const [name, setName] = useState('')
  const [color, setColor] = useState(COLORS[0])

  const selectedSubject = selectedState
    ? subjects.find((s) => s.id === selectedState.subjectId)
    : undefined

  useEffect(() => {
    if (!selectedSubject) return
    try {
      localStorage.setItem('study-center:last-subject', selectedSubject.id)
    } catch {
      /* ignore */
    }
  }, [selectedSubject])

  // Si hay una asignatura seleccionada, mostramos su vista detalle dedicada
  if (selectedSubject) {
    return (
      <SubjectDetail
        subject={selectedSubject}
        initialTab={selectedState?.tab}
        initialNoteId={selectedState?.noteId}
        initialDocId={selectedState?.docId}
        onBack={() => setSelectedState(null)}
        onOpenNotes={onOpenNotes}
      />
    )
  }

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!name.trim()) return
    const newSubject = addSubject(name.trim(), color)
    setName('')
    setSelectedState({ subjectId: newSubject.id })
  }

  const remove = (e: React.MouseEvent, id: string, title: string): void => {
    e.stopPropagation()
    const count = notes.filter((n) => n.subjectId === id).length
    const extra = count ? `\nSus ${count} notas se conservarán sin asignatura.` : ''
    if (confirm(`¿Eliminar "${title}"?${extra}`)) {
      deleteSubject(id)
    }
  }

  return (
    <div className="space-y-5 pb-16">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Asignaturas</h1>
        <p className="text-xs text-muted">
          Selecciona una asignatura para acceder a sus documentos PDF, temario, notas y exámenes.
        </p>
      </div>

      <form onSubmit={submit} className="glass flex flex-wrap items-center gap-3 p-4">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nueva asignatura (p. ej. Anatomía, Matemáticas, Derecho...)"
          aria-label="Nombre de la nueva asignatura"
          className="min-w-48 flex-1 rounded-lg border border-line bg-surface-strong px-3 py-2 text-sm outline-none focus:border-accent"
        />
        <div className="flex gap-2" role="group" aria-label="Color de la asignatura">
          {COLORS.map((c) => (
            <button
              type="button"
              key={c}
              onClick={() => setColor(c)}
              aria-label={`Color ${c}`}
              aria-pressed={color === c}
              style={{ background: c }}
              className={`h-6 w-6 rounded-full transition hover:scale-110 ${
                color === c ? 'ring-2 ring-accent-strong ring-offset-2 ring-offset-transparent' : ''
              }`}
            />
          ))}
        </div>
        <button
          type="submit"
          disabled={!name.trim()}
          title={name.trim() ? undefined : 'Escribe un nombre para añadir la asignatura'}
          className="flex items-center gap-1 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-bg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={16} /> Añadir
        </button>
      </form>

      {subjects.length === 0 && (
        <p className="glass p-8 text-center text-sm text-muted">
          Aún no hay asignaturas. Crea la primera arriba 🌱
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {subjects.map((s) => (
          <motion.article
            key={s.id}
            layout
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={() => setSelectedState({ subjectId: s.id })}
            onKeyDown={(e) => {
              // Solo cuando el foco está en la tarjeta (no en el botón de eliminar)
              if (e.target !== e.currentTarget) return
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setSelectedState({ subjectId: s.id })
              }
            }}
            role="button"
            tabIndex={0}
            aria-label={`Abrir ${s.name} (${s.progress}% de progreso)`}
            className="glass group relative flex cursor-pointer flex-col justify-between gap-4 overflow-hidden p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent hover:shadow-lg"
          >
            {/* Barra superior de color */}
            <div
              className="absolute top-0 right-0 left-0 h-1.5"
              style={{ backgroundColor: s.color }}
            />

            <header className="flex items-center justify-between gap-2.5 pt-1">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full shadow-2xs"
                  style={{ background: s.color }}
                />
                <h2 className="truncate text-base font-semibold text-ink transition group-hover:text-accent-strong">
                  {s.name}
                </h2>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => remove(e, s.id, s.name)}
                  aria-label="Eliminar asignatura"
                  title="Eliminar asignatura"
                  className="rounded-lg p-1 text-muted opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 hover:text-red-400 focus-visible:opacity-100"
                >
                  <Trash2 size={15} />
                </button>
                <ChevronRight
                  size={16}
                  className="text-muted transition group-hover:translate-x-0.5 group-hover:text-accent-strong"
                />
              </div>
            </header>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted">Progreso</span>
                <span className="font-semibold tabular-nums" style={{ color: s.color }}>
                  {s.progress}%
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-line/65">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${s.progress}%`, backgroundColor: s.color }}
                />
              </div>
            </div>
          </motion.article>
        ))}
      </div>
    </div>
  )
}
