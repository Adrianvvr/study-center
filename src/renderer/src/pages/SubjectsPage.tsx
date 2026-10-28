import { useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useData } from '../context/DataContext'
import { formatMinutes } from '../lib/dates'
import SubjectDetail from '../components/subjects/SubjectDetail'

const COLORS = ['#b8a4f0', '#f0a4c0', '#9fe0c4', '#9fcdf0', '#f0bfa0', '#f0e09f']

export default function SubjectsPage(): React.JSX.Element {
  const { subjects, notes, sessions, addSubject, updateSubject, deleteSubject } = useData()
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [color, setColor] = useState(COLORS[0])

  const selectedSubject = subjects.find((s) => s.id === selectedSubjectId)

  // Si hay una asignatura seleccionada, mostramos su vista detalle dedicada
  if (selectedSubject) {
    return <SubjectDetail subject={selectedSubject} onBack={() => setSelectedSubjectId(null)} />
  }

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!name.trim()) return
    const newSubject = addSubject(name.trim(), color)
    setName('')
    // Opcionalmente podemos navegar directamente al detalle de la nueva asignatura
    setSelectedSubjectId(newSubject.id)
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
          Haz clic en cualquier asignatura para gestionar su temario, fases de estudio, notas
          rápidas y simulacros.
        </p>
      </div>

      <form onSubmit={submit} className="glass flex flex-wrap items-center gap-3 p-4">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nueva asignatura (p. ej. Anatomía, Matemáticas, Derecho...)"
          className="min-w-48 flex-1 rounded-lg border border-line bg-surface-strong px-3 py-2 text-sm outline-none focus:border-accent"
        />
        <div className="flex gap-2">
          {COLORS.map((c) => (
            <button
              type="button"
              key={c}
              onClick={() => setColor(c)}
              aria-label={`Color ${c}`}
              style={{ background: c }}
              className={`h-6 w-6 rounded-full transition hover:scale-110 ${
                color === c ? 'ring-2 ring-accent-strong ring-offset-2 ring-offset-transparent' : ''
              }`}
            />
          ))}
        </div>
        <button
          type="submit"
          className="flex items-center gap-1 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-bg transition hover:opacity-90"
        >
          <Plus size={16} /> Añadir
        </button>
      </form>

      {subjects.length === 0 && (
        <p className="glass p-8 text-center text-sm text-muted">
          Aún no hay asignaturas. Crea la primera arriba 🌱
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {subjects.map((s) => {
          const hasTopics = s.topics.length > 0
          const studiedMin = sessions
            .filter((x) => x.subjectId === s.id)
            .reduce((a, x) => a + x.minutes, 0)
          const notesCount = notes.filter((n) => n.subjectId === s.id).length
          const practiceCount = s.practice.length

          return (
            <motion.article
              key={s.id}
              layout
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              onClick={() => setSelectedSubjectId(s.id)}
              className="glass group cursor-pointer space-y-3.5 p-5 transition-all duration-200 hover:-translate-y-1 hover:border-accent hover:shadow-lg relative overflow-hidden"
            >
              {/* Barra superior de color */}
              <div
                className="absolute top-0 left-0 right-0 h-1.5"
                style={{ backgroundColor: s.color }}
              />

              <header className="flex items-center gap-3 pt-1">
                <span
                  className="h-3.5 w-3.5 rounded-full shrink-0 shadow-xs"
                  style={{ background: s.color }}
                />
                <input
                  value={s.name}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => updateSubject(s.id, { name: e.target.value })}
                  aria-label="Nombre de la asignatura"
                  className="min-w-0 flex-1 bg-transparent font-semibold outline-none hover:text-accent-strong"
                />
                <button
                  type="button"
                  onClick={(e) => remove(e, s.id, s.name)}
                  aria-label="Eliminar asignatura"
                  className="text-muted transition hover:text-red-400 p-1 rounded-lg"
                >
                  <Trash2 size={16} />
                </button>
              </header>

              {/* Barra de progreso global */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted">Progreso global</span>
                  <span className="font-semibold text-ink">{s.progress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-line">
                  <motion.div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ background: s.color }}
                    animate={{ width: `${s.progress}%` }}
                  />
                </div>
              </div>

              {/* Si no tiene temas, permite control manual de progreso */}
              {!hasTopics && (
                <div
                  className="flex items-center gap-3 text-xs text-muted"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={s.progress}
                    onChange={(e) => updateSubject(s.id, { progress: Number(e.target.value) })}
                    aria-label="Progreso"
                    className="flex-1 accent-(--accent)"
                  />
                  <span className="w-10 text-right font-medium text-ink">{s.progress}%</span>
                </div>
              )}

              {/* Resumen de contenido y enlace a detalle */}
              <div className="flex items-center justify-between border-t border-line/60 pt-3 text-xs text-muted">
                <div className="flex items-center gap-2">
                  <span>{s.topics.length} temas</span>
                  <span>·</span>
                  <span>{practiceCount} simulacros</span>
                  <span>·</span>
                  <span>{notesCount} notas</span>
                  <span>·</span>
                  <span>{formatMinutes(studiedMin)}</span>
                </div>

                <div className="flex items-center gap-1 font-medium text-accent-strong group-hover:translate-x-0.5 transition">
                  <span>Ver detalle</span>
                  <ChevronRight size={14} />
                </div>
              </div>
            </motion.article>
          )
        })}
      </div>
    </div>
  )
}
