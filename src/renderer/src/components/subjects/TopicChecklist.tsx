import { useState } from 'react'
import { BookOpen, Check, FileText, Plus, RefreshCw, Trash2 } from 'lucide-react'
import type { FullSubject } from '../../lib/subjects'
import { topicCompletedPhases } from '../../lib/subjects'
import type { TopicPhases } from '../../../../shared/types'

interface TopicChecklistProps {
  subject: FullSubject
  onUpdateTopics: (topics: FullSubject['topics']) => void
}

export default function TopicChecklist({
  subject,
  onUpdateTopics
}: TopicChecklistProps): React.JSX.Element {
  const [newTitle, setNewTitle] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')

  const topics = subject.topics

  const handleAddTopic = (e: React.FormEvent): void => {
    e.preventDefault()
    const trimmed = newTitle.trim()
    if (!trimmed) return

    const newTopic = {
      id: crypto.randomUUID(),
      title: trimmed,
      status: 'todo' as const,
      reviews: 0,
      phases: {
        read: false,
        summary: false,
        reviewed: false
      }
    }

    onUpdateTopics([...topics, newTopic])
    setNewTitle('')
  }

  const handleTogglePhase = (topicId: string, phase: keyof TopicPhases): void => {
    const updated = topics.map((t) => {
      if (t.id !== topicId) return t
      const nextPhases = {
        ...t.phases,
        [phase]: !t.phases[phase]
      }
      return {
        ...t,
        phases: nextPhases
      }
    })
    onUpdateTopics(updated)
  }

  const handleDeleteTopic = (topicId: string, title: string): void => {
    if (confirm(`¿Eliminar el tema "${title}"?`)) {
      onUpdateTopics(topics.filter((t) => t.id !== topicId))
    }
  }

  const startEditing = (id: string, title: string): void => {
    setEditingId(id)
    setEditingTitle(title)
  }

  const saveEditing = (id: string): void => {
    if (editingTitle.trim()) {
      onUpdateTopics(topics.map((t) => (t.id === id ? { ...t, title: editingTitle.trim() } : t)))
    }
    setEditingId(null)
  }

  const totalPossible = topics.length * 3
  const totalCompleted = topics.reduce((acc, t) => acc + topicCompletedPhases(t), 0)
  const percent = totalPossible > 0 ? Math.round((totalCompleted / totalPossible) * 100) : 0

  return (
    <section className="glass space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-ink">Planificación y Temario</h2>
          <p className="text-xs text-muted">
            Marca las fases de estudio de cada tema para calcular el progreso de la materia.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-accent-soft px-3 py-1.5 text-xs font-medium text-accent-strong">
          <span>
            {totalCompleted} de {totalPossible} fases ({percent}%)
          </span>
        </div>
      </div>

      {/* Formulario para añadir nuevo tema */}
      <form onSubmit={handleAddTopic} className="flex gap-2">
        <input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Nombre del nuevo tema (ej.: Tema 1: Introducción y conceptos clave)"
          className="min-w-0 flex-1 rounded-xl border border-line bg-surface-strong px-3.5 py-2 text-sm outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={!newTitle.trim()}
          className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-bg transition hover:opacity-90 disabled:opacity-50"
        >
          <Plus size={16} /> Añadir tema
        </button>
      </form>

      {/* Lista de temas */}
      {topics.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-8 text-center">
          <BookOpen size={28} className="mx-auto mb-2 text-muted opacity-60" />
          <p className="text-sm font-medium text-ink">Aún no hay temas añadidos</p>
          <p className="text-xs text-muted mt-1">
            Escribe el nombre del primer tema arriba para comenzar a estructurar tu temario.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {topics.map((t, index) => {
            const completedCount = topicCompletedPhases(t)
            const isFull = completedCount === 3

            return (
              <li
                key={t.id}
                className={`group rounded-xl border border-line p-3 transition ${
                  isFull ? 'bg-accent-soft/30' : 'bg-surface-strong/60 hover:bg-surface-strong'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-xs font-semibold text-accent-strong">
                      {index + 1}
                    </span>

                    {editingId === t.id ? (
                      <input
                        value={editingTitle}
                        autoFocus
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onBlur={() => saveEditing(t.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveEditing(t.id)
                          if (e.key === 'Escape') setEditingId(null)
                        }}
                        className="min-w-0 flex-1 rounded-lg border border-accent bg-surface-strong px-2 py-0.5 text-sm font-medium outline-none"
                      />
                    ) : (
                      <span
                        onClick={() => startEditing(t.id, t.title)}
                        title="Haz clic para renombrar"
                        className={`min-w-0 flex-1 cursor-pointer truncate text-sm font-medium transition hover:text-accent-strong ${
                          isFull ? 'text-ink' : 'text-ink'
                        }`}
                      >
                        {t.title}
                      </span>
                    )}
                  </div>

                  {/* Botones de acción del tema */}
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold transition ${
                        isFull
                          ? 'bg-accent text-bg'
                          : completedCount > 0
                            ? 'bg-accent-soft text-accent-strong'
                            : 'bg-line/40 text-muted'
                      }`}
                    >
                      {completedCount}/3 {isFull ? '✓ Completado' : 'fases'}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleDeleteTopic(t.id, t.title)}
                      aria-label="Eliminar tema"
                      className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Fases de estudio del tema */}
                <div className="mt-2.5 flex flex-wrap items-center gap-2 pt-2 border-t border-line/60">
                  <PhaseCheckbox
                    label="Leído"
                    icon={<BookOpen size={12} />}
                    checked={t.phases.read}
                    onChange={() => handleTogglePhase(t.id, 'read')}
                  />
                  <PhaseCheckbox
                    label="Resumen"
                    icon={<FileText size={12} />}
                    checked={t.phases.summary}
                    onChange={() => handleTogglePhase(t.id, 'summary')}
                  />
                  <PhaseCheckbox
                    label="Repasado"
                    icon={<RefreshCw size={12} />}
                    checked={t.phases.reviewed}
                    onChange={() => handleTogglePhase(t.id, 'reviewed')}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function PhaseCheckbox({
  label,
  icon,
  checked,
  onChange
}: {
  label: string
  icon: React.ReactNode
  checked: boolean
  onChange: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onChange}
      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
        checked
          ? 'bg-accent text-bg shadow-xs'
          : 'bg-surface border border-line text-muted hover:border-accent hover:text-ink'
      }`}
    >
      <span
        className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm border ${
          checked ? 'border-bg bg-bg text-accent' : 'border-line bg-surface-strong'
        }`}
      >
        {checked && <Check size={10} strokeWidth={3} />}
      </span>
      {icon}
      <span>{label}</span>
    </button>
  )
}
