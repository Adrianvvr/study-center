import { useState } from 'react'
import { motion } from 'framer-motion'
import { Plus, Trash2 } from 'lucide-react'
import { useData } from '../context/DataContext'
import { formatMinutes } from '../lib/dates'

const COLORS = ['#b8a4f0', '#f0a4c0', '#9fe0c4', '#9fcdf0', '#f0bfa0', '#f0e09f']

export default function SubjectsPage(): React.JSX.Element {
  const { subjects, notes, sessions, addSubject, updateSubject, deleteSubject } = useData()
  const [name, setName] = useState('')
  const [color, setColor] = useState(COLORS[0])

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!name.trim()) return
    addSubject(name.trim(), color)
    setName('')
  }

  const remove = (id: string, title: string): void => {
    const count = notes.filter((n) => n.subjectId === id).length
    const extra = count ? `\nSus ${count} notas se conservarán sin asignatura.` : ''
    if (confirm(`¿Eliminar "${title}"?${extra}`)) deleteSubject(id)
  }

  return (
    <div className="space-y-5 pb-16">
      <h1 className="text-2xl font-semibold">Asignaturas</h1>

      <form onSubmit={submit} className="glass flex flex-wrap items-center gap-3 p-4">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nueva asignatura (p. ej. Anatomía)"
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
          className="flex items-center gap-1 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-bg"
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
        {subjects.map((s) => (
          <motion.article
            key={s.id}
            layout
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="glass space-y-3 p-5"
          >
            <header className="flex items-center gap-3">
              <span className="h-3 w-3 rounded-full" style={{ background: s.color }} />
              <input
                value={s.name}
                onChange={(e) => updateSubject(s.id, { name: e.target.value })}
                aria-label="Nombre de la asignatura"
                className="min-w-0 flex-1 bg-transparent font-semibold outline-none"
              />
              <button
                onClick={() => remove(s.id, s.name)}
                aria-label="Eliminar asignatura"
                className="text-muted transition hover:text-ink"
              >
                <Trash2 size={16} />
              </button>
            </header>

            <div className="h-2 overflow-hidden rounded-full bg-line">
              <motion.div
                className="h-full rounded-full"
                style={{ background: s.color }}
                animate={{ width: `${s.progress}%` }}
              />
            </div>
            <div className="flex items-center gap-3 text-xs text-muted">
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
            <p className="text-xs text-muted">
              {notes.filter((n) => n.subjectId === s.id).length} notas ·{' '}
              {formatMinutes(
                sessions.filter((x) => x.subjectId === s.id).reduce((a, x) => a + x.minutes, 0)
              )}{' '}
              estudiados
            </p>
          </motion.article>
        ))}
      </div>
    </div>
  )
}
