import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  BookOpen,
  CalendarPlus,
  Check,
  ChevronRight,
  Clock,
  FileText,
  GraduationCap,
  Pause,
  Pencil,
  Play,
  StickyNote,
  Trash2
} from 'lucide-react'
import type { PdfDocMeta } from '../../shared/types'
import type { FullSubject } from '../../lib/subjects'
import { daysLabel, daysLeft, formatFullDate, formatMinutes, localDateStr } from '../../lib/dates'
import { listDocs } from '../../lib/pdfStore'
import { useBackHandler } from '../../lib/backHandler'
import { nextExam, subjectExams, topicCounts } from '../../lib/subjects'
import {
  useDataActions,
  useNotes,
  useReminders,
  useSessions,
  useSubjects
} from '../../context/DataContext'
import { usePomodoro } from '../../context/PomodoroContext'
import { useConfirm } from '../ui/ConfirmProvider'
import TopicChecklist from './TopicChecklist'
import PracticeTracker from './PracticeTracker'
import SubjectNotes from './SubjectNotes'
import StudySpace from './pdf/StudySpace'

const COLORS = ['#b8a4f0', '#f0a4c0', '#9fe0c4', '#9fcdf0', '#f0bfa0', '#f0e09f']

export type DetailTab = 'docs' | 'topics' | 'notes' | 'practice'

interface SubjectDetailProps {
  subject: FullSubject
  initialTab?: DetailTab
  initialNoteId?: string | null
  initialDocId?: string | null
  onBack: () => void
  onSelectSubject?: (subjectId: string) => void
  onOpenNotes?: (opts: { noteId?: string; subjectId?: string }) => void
}

export default function SubjectDetail({
  subject,
  initialTab = 'docs',
  initialNoteId = null,
  initialDocId = null,
  onBack,
  onSelectSubject,
  onOpenNotes
}: SubjectDetailProps): React.JSX.Element {
  const subjects = useSubjects()
  const notes = useNotes()
  const reminders = useReminders()
  const sessions = useSessions()
  const { updateSubject, deleteSubject, addReminder, updateReminder, deleteReminder } =
    useDataActions()
  const pomo = usePomodoro()
  const askConfirm = useConfirm()

  const [activeTab, setActiveTab] = useState<DetailTab>(initialTab)
  const [editingTitle, setEditingTitle] = useState(false)
  const [name, setName] = useState(subject.name)
  const [colorMenuPos, setColorMenuPos] = useState<{ top: number; left: number } | null>(null)
  const colorPickerOpen = colorMenuPos !== null

  // Contador de documentos PDF de la asignatura para la pestaña PDFs
  const [docsCount, setDocsCount] = useState(0)

  // Formulario rápido para convocar un examen real de esta asignatura
  const [examFormOpen, setExamFormOpen] = useState(false)
  const [examTitle, setExamTitle] = useState('')
  const [examDate, setExamDate] = useState(localDateStr())
  const [examTime, setExamTime] = useState('')

  useEffect(() => {
    let cancelled = false
    listDocs(subject.id)
      .then((list) => {
        if (!cancelled) setDocsCount(list.length)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [subject.id])

  // Esc, resize o scroll cierran el selector de color (sin disparar el atajo global de Esc)
  useEffect(() => {
    if (!colorPickerOpen) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setColorMenuPos(null)
    }
    const closeMenu = (): void => setColorMenuPos(null)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', closeMenu)
    window.addEventListener('scroll', closeMenu, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', closeMenu)
      window.removeEventListener('scroll', closeMenu, true)
    }
  }, [colorPickerOpen])

  useBackHandler(true, () => {
    if (colorPickerOpen) {
      setColorMenuPos(null)
      return true
    }
    if (editingTitle) {
      setEditingTitle(false)
      setName(subject.name)
      return true
    }
    if (examFormOpen) {
      setExamFormOpen(false)
      return true
    }
    onBack()
    return true
  })

  const studyMinutes = useMemo(
    () => sessions.filter((s) => s.subjectId === subject.id).reduce((acc, s) => acc + s.minutes, 0),
    [sessions, subject.id]
  )

  const subjectNotesCount = useMemo(
    () => notes.reduce((acc, n) => (n.subjectId === subject.id ? acc + 1 : acc), 0),
    [notes, subject.id]
  )

  const examsList = useMemo(() => subjectExams(reminders, subject.id), [reminders, subject.id])
  const counts = useMemo(() => topicCounts(subject), [subject])

  const upcoming = useMemo(() => nextExam(reminders, subject.id), [reminders, subject.id])
  const upcomingDays = upcoming ? daysLeft(upcoming.date) : null
  const isStudyingThis = pomo.running && pomo.subjectId === subject.id

  const handleAddSubjectExam = (e: React.FormEvent): void => {
    e.preventDefault()
    const clean = examTitle.trim() || `Examen de ${subject.name}`
    if (!examDate) return
    addReminder({
      title: clean,
      date: examDate,
      time: examTime || null,
      isExam: true,
      subjectId: subject.id
    })
    setExamTitle('')
    setExamTime('')
    setExamFormOpen(false)
  }

  const handleToggleSubjectPomodoro = (): void => {
    if (isStudyingThis) {
      pomo.pause()
      return
    }
    pomo.setSubjectId(subject.id)
    if (pomo.phase !== 'study') pomo.setPhase('study')
    pomo.start()
  }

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
    setColorMenuPos(null)
  }

  const handleDelete = async (): Promise<void> => {
    const ok = await askConfirm({
      title: `¿Eliminar «${subject.name}»?`,
      description: subjectNotesCount
        ? `Se eliminarán su temario y sus documentos PDF vinculados.\nSus ${subjectNotesCount} notas se conservarán sin asignatura.`
        : 'Se eliminarán su temario y sus documentos PDF vinculados.',
      confirmLabel: 'Eliminar asignatura'
    })
    if (ok) {
      deleteSubject(subject.id)
      onBack()
    }
  }

  const handleDocsChanged = useCallback((updated: PdfDocMeta[]) => {
    setDocsCount(updated.length)
  }, [])

  const handleUpdateTopics = useCallback(
    (newTopics: FullSubject['topics']) => updateSubject(subject.id, { topics: newTopics }),
    [subject.id, updateSubject]
  )

  const handleUpdateTargetVueltas = useCallback(
    (target: number) => updateSubject(subject.id, { targetVueltas: target }),
    [subject.id, updateSubject]
  )

  const handleUpdatePractice = useCallback(
    (newList: FullSubject['practice']) => updateSubject(subject.id, { practice: newList }),
    [subject.id, updateSubject]
  )

  return (
    <div className="space-y-5 pb-20">
      {/* Barra superior: migas de pan + cambio rápido de asignatura + Pomodoro + eliminar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Ruta actual" className="flex min-w-0 flex-1 items-center gap-1.5">
          <button
            type="button"
            onClick={onBack}
            className="group flex shrink-0 items-center gap-2 rounded-xl bg-surface px-3.5 py-2 text-sm font-medium text-muted transition hover:bg-surface-strong hover:text-ink"
          >
            <ArrowLeft size={16} className="transition group-hover:-translate-x-1" />
            <span>Asignaturas</span>
          </button>

          {subjects.length > 1 && onSelectSubject && (
            <>
              <ChevronRight size={14} className="shrink-0 text-muted/70" aria-hidden />
              <select
                value={subject.id}
                onChange={(e) => onSelectSubject(e.target.value)}
                aria-label="Cambiar de asignatura"
                title="Cambiar rápidamente a otra asignatura"
                className="min-w-0 flex-1 cursor-pointer truncate rounded-xl border border-line/70 bg-surface px-3 py-2 text-sm font-semibold text-ink outline-none transition hover:border-accent hover:bg-surface-strong focus:border-accent sm:max-w-52 sm:flex-none"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id} className="bg-surface-strong text-ink">
                    {s.name}
                  </option>
                ))}
              </select>
            </>
          )}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleSubjectPomodoro}
            title="Asignar esta asignatura al Pomodoro e iniciar/pausar"
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              isStudyingThis
                ? 'bg-accent text-bg shadow-xs'
                : 'bg-accent-soft text-accent-strong hover:bg-accent hover:text-bg'
            }`}
          >
            {isStudyingThis ? <Pause size={13} /> : <Play size={13} />}
            <span>{isStudyingThis ? 'Estudiando ahora (Pausar)' : 'Estudiar con Pomodoro'}</span>
          </button>

          <button
            type="button"
            onClick={handleDelete}
            aria-label="Eliminar asignatura"
            title="Eliminar esta asignatura"
            className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs text-muted transition hover:border-red-400 hover:text-red-500"
          >
            <Trash2 size={14} />
            <span className="hidden sm:inline">Eliminar</span>
          </button>
        </div>
      </div>

      {/* Cabecera limpia y visual de la asignatura */}
      <motion.header
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass relative overflow-hidden border-t-4 p-5"
        style={{ borderTopColor: subject.color }}
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            {/* Selector de color */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  if (colorMenuPos) {
                    setColorMenuPos(null)
                    return
                  }
                  const rect = e.currentTarget.getBoundingClientRect()
                  const menuWidth = 200
                  const left = Math.min(Math.max(8, rect.left), window.innerWidth - menuWidth - 8)
                  const top = Math.min(rect.bottom + 8, window.innerHeight - 56)
                  setColorMenuPos({ top, left })
                }}
                title="Cambiar color de la asignatura"
                aria-label="Cambiar color de la asignatura"
                aria-haspopup="true"
                aria-expanded={colorPickerOpen}
                className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-surface shadow-sm transition hover:scale-110"
                style={{ backgroundColor: subject.color }}
              />
              {colorMenuPos &&
                createPortal(
                  <>
                    <div
                      className="fixed inset-0 z-[60]"
                      onClick={() => setColorMenuPos(null)}
                      aria-hidden="true"
                    />
                    <div
                      role="group"
                      aria-label="Colores disponibles"
                      style={{ top: colorMenuPos.top, left: colorMenuPos.left }}
                      className="fixed z-[61] flex gap-1.5 rounded-xl border border-line bg-surface-strong p-2 shadow-xl"
                    >
                      {COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => handleChangeColor(c)}
                          aria-label={`Color ${c}`}
                          aria-pressed={subject.color === c}
                          className="h-6 w-6 rounded-full transition hover:scale-110"
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </>,
                  document.body
                )}
            </div>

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
                  aria-label="Nombre de la asignatura"
                  className="w-full max-w-md rounded-lg border border-accent bg-surface-strong px-2 py-0.5 text-2xl font-bold outline-none"
                />
              ) : (
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-2xl font-bold text-ink">{subject.name}</h1>
                  <button
                    type="button"
                    onClick={() => setEditingTitle(true)}
                    title="Editar nombre"
                    aria-label="Editar nombre de la asignatura"
                    className="rounded-lg p-1 text-muted transition hover:text-ink"
                  >
                    <Pencil size={15} />
                  </button>
                </div>
              )}

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-strong/80 px-2.5 py-0.5 font-medium text-ink">
                  <Clock size={12} className="text-accent-strong" />
                  {formatMinutes(studyMinutes)} de estudio
                </span>

                {upcoming && upcomingDays !== null && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('practice')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-0.5 font-semibold text-accent-strong transition hover:opacity-90"
                  >
                    <GraduationCap size={13} />
                    <span>
                      {upcoming.title} · {daysLabel(upcomingDays)}
                      {upcoming.time ? ` (${upcoming.time})` : ''}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Progreso visual compacto */}
          <div className="flex min-w-56 flex-col gap-1.5 md:items-end">
            <div className="flex w-full items-baseline justify-between gap-3">
              <span className="text-xs font-medium text-muted">
                {counts.total > 0
                  ? `Dominio (${counts.targetVueltas} ${counts.targetVueltas === 1 ? 'vuelta obj.' : 'vueltas obj.'})`
                  : 'Progreso general'}
              </span>
              <span className="text-2xl font-bold tabular-nums" style={{ color: subject.color }}>
                {subject.progress}%
              </span>
            </div>

            {counts.total > 0 ? (
              <>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-line/60">
                  <div
                    className="h-full transition-all duration-500"
                    style={{
                      width: `${Math.round((counts.completed / counts.total) * 100)}%`,
                      backgroundColor: subject.color
                    }}
                    title={`${counts.completed} temas con objetivo cumplido`}
                  />
                  <div
                    className="h-full opacity-45 transition-all duration-500"
                    style={{
                      width: `${Math.round((counts.inProgress / counts.total) * 100)}%`,
                      backgroundColor: subject.color
                    }}
                    title={`${counts.inProgress} temas en curso`}
                  />
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] text-muted">
                  <span>
                    🔁 {counts.totalReviews}/{counts.totalTargetVueltas} vueltas
                  </span>
                  <span>·</span>
                  <span>
                    ✓ {counts.completed}/{counts.total} listos
                  </span>
                  <span>·</span>
                  <span>
                    📖 {counts.readCount}/{counts.total} leídos
                  </span>
                  <span>·</span>
                  <span>
                    📝 {counts.summaryCount}/{counts.total} resúmenes
                  </span>
                </div>
              </>
            ) : (
              <div className="flex w-full items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateSubject(subject.id, { progress: Math.max(0, subject.progress - 10) })
                  }
                  aria-label="Restar 10% de progreso"
                  className="rounded-lg border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-muted hover:text-ink"
                >
                  −10%
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={subject.progress}
                  onChange={(e) => updateSubject(subject.id, { progress: Number(e.target.value) })}
                  aria-label="Ajustar progreso manual"
                  className="flex-1 accent-(--accent)"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateSubject(subject.id, { progress: Math.min(100, subject.progress + 10) })
                  }
                  aria-label="Sumar 10% de progreso"
                  className="rounded-lg border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-muted hover:text-ink"
                >
                  +10%
                </button>
              </div>
            )}
          </div>
        </div>
      </motion.header>

      {/* Barra de secciones separadas */}
      <nav
        aria-label="Secciones de la asignatura"
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        <SectionNavCard
          active={activeTab === 'docs'}
          onClick={() => setActiveTab('docs')}
          icon={<FileText size={16} />}
          label="PDFs"
          sublabel={docsCount === 1 ? '1 documento' : `${docsCount} documentos`}
          badge={docsCount}
          accentColor={subject.color}
        />
        <SectionNavCard
          active={activeTab === 'topics'}
          onClick={() => setActiveTab('topics')}
          icon={<BookOpen size={16} />}
          label="Temario"
          sublabel={
            counts.total > 0 ? `${counts.completed}/${counts.total} listos` : 'Añadir temas'
          }
          badge={counts.total}
          accentColor={subject.color}
        />
        <SectionNavCard
          active={activeTab === 'notes'}
          onClick={() => setActiveTab('notes')}
          icon={<StickyNote size={16} />}
          label="Notas"
          sublabel={subjectNotesCount === 1 ? '1 apunte' : `${subjectNotesCount} apuntes`}
          badge={subjectNotesCount}
          accentColor={subject.color}
        />
        <SectionNavCard
          active={activeTab === 'practice'}
          onClick={() => setActiveTab('practice')}
          icon={<GraduationCap size={16} />}
          label="Exámenes"
          sublabel={`${examsList.length} exám. · ${subject.practice.length} sim.`}
          badge={examsList.length + subject.practice.length}
          accentColor={subject.color}
        />
      </nav>

      {/* ── SECCIONES INDIVIDUALES ─────────────────────────────────────────── */}
      {activeTab === 'docs' && (
        <StudySpace
          subject={subject}
          initialDocId={initialDocId}
          onDocsChange={handleDocsChanged}
        />
      )}

      {activeTab === 'topics' && (
        <TopicChecklist
          subject={subject}
          onUpdateTopics={handleUpdateTopics}
          onUpdateTargetVueltas={handleUpdateTargetVueltas}
        />
      )}

      {activeTab === 'notes' && (
        <SubjectNotes
          key={initialNoteId ?? 'all-notes'}
          subjectId={subject.id}
          initialOpenNoteId={initialNoteId}
          onOpenInNotes={
            onOpenNotes ? (noteId) => onOpenNotes({ noteId, subjectId: subject.id }) : undefined
          }
        />
      )}

      {activeTab === 'practice' && (
        <div className="space-y-5">
          {/* Exámenes reales vinculados con Agenda y Recordatorios */}
          <section className="glass space-y-3.5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-ink">Exámenes de {subject.name}</h2>
                <p className="text-xs text-muted">
                  Sincronizados automáticamente con la Agenda y el panel de Recordatorios.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExamFormOpen((o) => !o)}
                aria-expanded={examFormOpen}
                className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-bg transition hover:opacity-90"
              >
                <CalendarPlus size={14} />
                <span>{examFormOpen ? 'Cerrar' : 'Añadir examen'}</span>
              </button>
            </div>

            {examFormOpen && (
              <form
                onSubmit={handleAddSubjectExam}
                className="grid gap-2.5 rounded-xl border border-accent/40 bg-surface-strong p-3.5 sm:grid-cols-[1fr_140px_110px_auto]"
              >
                <input
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  placeholder={`Ej. Parcial 1 de ${subject.name}`}
                  aria-label="Título del examen"
                  autoFocus
                  className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink outline-none focus:border-accent"
                />
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  aria-label="Fecha del examen"
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"
                />
                <input
                  type="time"
                  value={examTime}
                  onChange={(e) => setExamTime(e.target.value)}
                  aria-label="Hora opcional"
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-bg transition hover:opacity-90"
                >
                  Guardar
                </button>
              </form>
            )}

            {examsList.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
                No hay exámenes programados todavía para esta asignatura.
              </p>
            ) : (
              <ul className="space-y-2">
                {examsList.map((ex) => {
                  const d = daysLeft(ex.date)
                  return (
                    <li
                      key={ex.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-line bg-surface-strong/65 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => updateReminder(ex.id, { done: !ex.done })}
                          title={ex.done ? 'Marcar como pendiente' : 'Marcar examen como realizado'}
                          aria-label={`${ex.title}: realizado`}
                          aria-pressed={!!ex.done}
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                            ex.done
                              ? 'border-accent bg-accent text-bg'
                              : 'border-line hover:border-accent'
                          }`}
                        >
                          {ex.done && <Check size={11} />}
                        </button>
                        <div className="min-w-0">
                          <p
                            className={`truncate text-sm font-semibold ${
                              ex.done ? 'text-muted line-through' : 'text-ink'
                            }`}
                          >
                            {ex.title}
                          </p>
                          <p className="text-[11px] text-muted">
                            {ex.date ? formatFullDate(ex.date) : 'Sin fecha'}
                            {ex.time ? ` · ${ex.time}` : ''}
                            {!ex.done && d !== null && d >= 0 ? ` · ${daysLabel(d)}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1 text-[11px] text-muted">
                          <span>Nota:</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="10"
                            placeholder="—"
                            value={ex.grade ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value
                              if (raw === '') {
                                updateReminder(ex.id, { grade: null })
                                return
                              }
                              const parsed = parseFloat(raw)
                              if (!isNaN(parsed)) {
                                updateReminder(ex.id, {
                                  grade: Math.min(10, Math.max(0, parsed)),
                                  done: true
                                })
                              }
                            }}
                            className="w-14 rounded-lg border border-line bg-surface px-2 py-1 text-center text-xs font-semibold text-ink outline-none focus:border-accent"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => deleteReminder(ex.id)}
                          title="Eliminar examen (se puede deshacer)"
                          aria-label={`Eliminar examen ${ex.title}`}
                          className="rounded-lg p-1 text-muted transition hover:text-red-400"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <PracticeTracker
            practice={subject.practice}
            onUpdatePractice={handleUpdatePractice}
          />
        </div>
      )}
    </div>
  )
}

function SectionNavCard({
  active,
  onClick,
  icon,
  label,
  sublabel,
  badge,
  accentColor
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
  sublabel: string
  badge?: number
  accentColor: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      style={active ? { borderColor: accentColor } : undefined}
      className={`flex min-w-0 items-center gap-2 rounded-2xl border p-2.5 text-left transition lg:gap-2.5 lg:p-3 ${
        active
          ? 'border-2 bg-surface-strong shadow-sm'
          : 'border-line/70 bg-surface/75 hover:bg-surface-strong'
      }`}
    >
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl lg:h-8 lg:w-8 ${
          active ? 'text-gray-900' : 'bg-accent-soft text-accent-strong'
        }`}
        style={active ? { backgroundColor: accentColor } : undefined}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-1">
          <span className="truncate text-xs font-bold text-ink sm:text-sm">{label}</span>
          {badge !== undefined && badge > 0 && (
            <span className="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.2 text-[10px] font-bold text-accent-strong">
              {badge}
            </span>
          )}
        </span>
        <span className="block truncate text-[10px] text-muted">{sublabel}</span>
      </span>
    </button>
  )
}
