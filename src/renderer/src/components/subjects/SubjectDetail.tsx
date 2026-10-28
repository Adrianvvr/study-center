import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Paperclip,
  Pencil,
  Sparkles,
  Trash2
} from 'lucide-react'
import type { FullSubject } from '../../lib/subjects'
import { formatMinutes } from '../../lib/dates'
import { topicCounts } from '../../lib/subjects'
import { useData } from '../../context/DataContext'
import TopicChecklist from './TopicChecklist'
import PracticeTracker from './PracticeTracker'
import SubjectNotes from './SubjectNotes'
import StudySpace from './pdf/StudySpace'

const COLORS = ['#b8a4f0', '#f0a4c0', '#9fe0c4', '#9fcdf0', '#f0bfa0', '#f0e09f']

interface SubjectDetailProps {
  subject: FullSubject
  onBack: () => void
}

export default function SubjectDetail({ subject, onBack }: SubjectDetailProps): React.JSX.Element {
  const { notes, sessions, updateSubject, deleteSubject } = useData()
  const [activeTab, setActiveTab] = useState<'all' | 'topics' | 'practice' | 'notes' | 'docs'>(
    'all'
  )
  const [editingTitle, setEditingTitle] = useState(false)
  const [name, setName] = useState(subject.name)
  const [colorPickerOpen, setColorPickerOpen] = useState(false)

  // Cálculos estadísticos
  const studyMinutes = sessions
    .filter((s) => s.subjectId === subject.id)
    .reduce((acc, s) => acc + s.minutes, 0)

  const subjectNotesCount = notes.filter((n) => n.subjectId === subject.id).length
  const counts = topicCounts(subject)

  const handleSaveTitle = (): void => {
    if (name.trim()) {
      updateSubject(subject.id, { name: name.trim() })
    } else {
      setName(subject.name)
    }
    setEditingTitle(false)
  }

  const handleChangeColor = (newColor: string): void => {
    updateSubject(subject.id, { color: newColor })
    setColorPickerOpen(false)
  }

  const handleDelete = (): void => {
    const extra = subjectNotesCount
      ? `\nSus ${subjectNotesCount} notas se conservarán sin asignatura.`
      : ''
    if (confirm(`¿Eliminar la asignatura "${subject.name}"?${extra}`)) {
      deleteSubject(subject.id)
      onBack()
    }
  }

  return (
    <div className="space-y-6 pb-20">
      {/* Botón de retorno y acciones rápidas */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="group flex items-center gap-2 rounded-xl bg-surface px-3.5 py-2 text-sm font-medium text-muted transition hover:bg-surface-strong hover:text-ink"
        >
          <ArrowLeft size={16} className="transition group-hover:-translate-x-1" />
          <span>Volver a Asignaturas</span>
        </button>

        <button
          type="button"
          onClick={handleDelete}
          aria-label="Eliminar asignatura"
          title="Eliminar esta asignatura"
          className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs text-muted transition hover:border-red-400 hover:text-red-500"
        >
          <Trash2 size={14} />
          <span>Eliminar</span>
        </button>
      </div>

      {/* Cabecera Principal con color asignado, título y progreso global */}
      <motion.header
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass overflow-hidden p-6 relative border-t-4"
        style={{ borderTopColor: subject.color }}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            {/* Color pill / Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setColorPickerOpen((o) => !o)}
                title="Cambiar color de la asignatura"
                className="h-8 w-8 rounded-full border-2 border-surface shadow-sm transition hover:scale-110 flex items-center justify-center"
                style={{ backgroundColor: subject.color }}
              />
              {colorPickerOpen && (
                <div className="absolute left-0 top-10 z-20 flex gap-1.5 rounded-xl border border-line bg-surface-strong p-2 shadow-lg">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => handleChangeColor(c)}
                      aria-label={`Color ${c}`}
                      className="h-6 w-6 rounded-full transition hover:scale-110"
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Título editable */}
            <div className="min-w-0 flex-1">
              {editingTitle ? (
                <input
                  value={name}
                  autoFocus
                  onChange={(e) => setName(e.target.value)}
                  onBlur={handleSaveTitle}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveTitle()
                    if (e.key === 'Escape') {
                      setName(subject.name)
                      setEditingTitle(false)
                    }
                  }}
                  className="rounded-lg border border-accent bg-surface-strong px-2 py-0.5 text-2xl font-bold outline-none"
                />
              ) : (
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold text-ink truncate">{subject.name}</h1>
                  <button
                    type="button"
                    onClick={() => setEditingTitle(true)}
                    title="Editar nombre"
                    className="rounded-lg p-1 text-muted transition hover:text-ink"
                  >
                    <Pencil size={15} />
                  </button>
                </div>
              )}
              <p className="text-xs text-muted mt-0.5">
                {counts.total > 0
                  ? `${counts.total} tema${counts.total === 1 ? '' : 's'} · ${counts.completed} completado${counts.completed === 1 ? '' : 's'}`
                  : 'Sin temario estructurado aún'}
              </p>
            </div>
          </div>

          {/* Indicador de Progreso Global */}
          <div className="flex flex-col items-end gap-1.5 min-w-44">
            <div className="flex items-baseline gap-2">
              <span className="text-xs text-muted font-medium">Progreso global</span>
              <span className="text-2xl font-bold" style={{ color: subject.color }}>
                {subject.progress}%
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-line/60">
              <motion.div
                className="h-full rounded-full transition-all duration-500"
                style={{ backgroundColor: subject.color }}
                initial={{ width: 0 }}
                animate={{ width: `${subject.progress}%` }}
              />
            </div>
            {counts.total > 0 && (
              <span className="text-[11px] text-muted">
                {counts.completedPhases} de {counts.totalPhases} fases completadas
              </span>
            )}
          </div>
        </div>

        {/* Resumen de métricas de la asignatura */}
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-line/60 pt-4 sm:grid-cols-4">
          <div className="flex items-center gap-2 text-xs text-muted">
            <Clock size={15} className="text-accent-strong shrink-0" />
            <span>
              <strong>{formatMinutes(studyMinutes)}</strong> de estudio
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted">
            <BookOpen size={15} className="text-accent-strong shrink-0" />
            <span>
              <strong>{counts.total}</strong> temas ({counts.completed} listos)
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted">
            <CheckCircle2 size={15} className="text-accent-strong shrink-0" />
            <span>
              <strong>{subject.practice.length}</strong> simulacros
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted">
            <FileText size={15} className="text-accent-strong shrink-0" />
            <span>
              <strong>{subjectNotesCount}</strong> notas Markdown
            </span>
          </div>
        </div>
      </motion.header>

      {/* Pestañas de filtrado de contenido */}
      <div className="flex gap-2 border-b border-line pb-2">
        <TabButton
          active={activeTab === 'all'}
          onClick={() => setActiveTab('all')}
          label="Todo"
          icon={<Sparkles size={14} />}
        />
        <TabButton
          active={activeTab === 'topics'}
          onClick={() => setActiveTab('topics')}
          label="Temario y Fases"
          count={counts.total}
          icon={<BookOpen size={14} />}
        />
        <TabButton
          active={activeTab === 'practice'}
          onClick={() => setActiveTab('practice')}
          label="Simulacros y Exámenes"
          count={subject.practice.length}
          icon={<CheckCircle2 size={14} />}
        />
        <TabButton
          active={activeTab === 'notes'}
          onClick={() => setActiveTab('notes')}
          label="Notas"
          count={subjectNotesCount}
          icon={<FileText size={14} />}
        />
        <TabButton
          active={activeTab === 'docs'}
          onClick={() => setActiveTab('docs')}
          label="Documentos / PDFs"
          icon={<Paperclip size={14} />}
        />
      </div>

      {/* Contenido según pestaña */}
      <div className="space-y-6">
        {(activeTab === 'all' || activeTab === 'topics') && (
          <TopicChecklist
            subject={subject}
            onUpdateTopics={(newTopics) => updateSubject(subject.id, { topics: newTopics })}
          />
        )}

        {(activeTab === 'all' || activeTab === 'practice') && (
          <PracticeTracker
            practice={subject.practice}
            onUpdatePractice={(newList) => updateSubject(subject.id, { practice: newList })}
          />
        )}

        {(activeTab === 'all' || activeTab === 'notes') && (
          <SubjectNotes subjectId={subject.id} />
        )}

        {activeTab === 'docs' && <StudySpace subjectId={subject.id} />}
      </div>
    </div>
  )
}

function TabButton({
  active,
  onClick,
  label,
  count,
  icon
}: {
  active: boolean
  onClick: () => void
  label: string
  count?: number
  icon: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition ${
        active
          ? 'bg-accent text-bg shadow-xs font-semibold'
          : 'bg-surface text-muted hover:bg-surface-strong hover:text-ink'
      }`}
    >
      {icon}
      <span>{label}</span>
      {count !== undefined && (
        <span
          className={`ml-1 rounded-full px-1.5 py-0.2 text-[10px] ${
            active ? 'bg-bg/20 text-bg' : 'bg-line text-muted'
          }`}
        >
          {count}
        </span>
      )}
    </button>
  )
}
