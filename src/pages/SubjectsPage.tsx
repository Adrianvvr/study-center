import { Suspense, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  Clock,
  GraduationCap,
  ListChecks,
  Pause,
  Play,
  Plus,
  StickyNote,
  Trash2
} from 'lucide-react'
import {
  useDataActions,
  useNotes,
  useReminders,
  useSessions,
  useSubjects
} from '../context/DataContext'
import { usePomodoro } from '../context/PomodoroContext'
import { useConfirm } from '../components/ui/ConfirmProvider'
import type { DetailTab } from '../components/subjects/SubjectDetail'
import { daysLabel, daysLeft, formatMinutes } from '../lib/dates'
import { isExamReminder } from '../lib/exams'
import { topicCounts } from '../lib/subjects'
import { preloadableLazy } from '../lib/preloadableLazy'
import type { Reminder } from '../shared/types'

const SubjectDetailLazy = preloadableLazy(() => import('../components/subjects/SubjectDetail'))
const SubjectDetail = SubjectDetailLazy.Component

function preloadSubjectDetail(): void {
  void SubjectDetailLazy.preload().catch(() => {})
}

const COLORS = ['#b8a4f0', '#f0a4c0', '#9fe0c4', '#9fcdf0', '#f0bfa0', '#f0e09f']

interface SubjectsPageProps {
  initialSubjectId?: string | null
  initialTab?: DetailTab
  initialDocId?: string | null
  initialNoteId?: string | null
  onOpenNotes?: (opts: { noteId?: string; subjectId?: string }) => void
}

export default function SubjectsPage({
  initialSubjectId = null,
  initialTab,
  initialDocId = null,
  initialNoteId = null,
  onOpenNotes
}: SubjectsPageProps): React.JSX.Element {
  const subjects = useSubjects()
  const notes = useNotes()
  const reminders = useReminders()
  const sessions = useSessions()
  const { addSubject, deleteSubject } = useDataActions()
  const pomo = usePomodoro()
  const askConfirm = useConfirm()

  // Precarga la vista detalle justo tras pintar el listado para que abrir una asignatura sea instantáneo
  useEffect(() => {
    const raf = requestAnimationFrame(preloadSubjectDetail)
    return () => cancelAnimationFrame(raf)
  }, [])
  const [selectedState, setSelectedState] = useState<{
    subjectId: string
    tab?: DetailTab
    noteId?: string | null
    docId?: string | null
  } | null>(() =>
    initialSubjectId
      ? { subjectId: initialSubjectId, tab: initialTab, noteId: initialNoteId, docId: initialDocId }
      : null
  )
  const [name, setName] = useState('')
  const [color, setColor] = useState(COLORS[0])
  const [justAdded, setJustAdded] = useState<{ id: string; name: string } | null>(null)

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

  const stats = useMemo(() => {
    const noteCount = new Map<string, number>()
    for (const n of notes) {
      if (n.subjectId) noteCount.set(n.subjectId, (noteCount.get(n.subjectId) ?? 0) + 1)
    }
    const minutes = new Map<string, number>()
    for (const s of sessions) {
      if (s.subjectId) minutes.set(s.subjectId, (minutes.get(s.subjectId) ?? 0) + s.minutes)
    }
    return { noteCount, minutes }
  }, [notes, sessions])

  const nextExamBySubject = useMemo(() => {
    const map = new Map<string, Reminder>()
    for (const r of reminders) {
      if (r.done || !r.subjectId || !isExamReminder(r)) continue
      const d = daysLeft(r.date)
      if (d === null || d < 0) continue
      const cur = map.get(r.subjectId)
      if (!cur || (r.date ?? '').localeCompare(cur.date ?? '') < 0) {
        map.set(r.subjectId, r)
      }
    }
    return map
  }, [reminders])

  // Si hay una asignatura seleccionada, mostramos su vista detalle dedicada
  if (selectedSubject) {
    return (
      <Suspense
        fallback={
          <div role="status" className="flex h-40 items-center justify-center text-xs text-muted">
            Cargando…
          </div>
        }
      >
        <SubjectDetail
          key={selectedSubject.id}
          subject={selectedSubject}
          initialTab={selectedState?.tab}
          initialNoteId={selectedState?.noteId}
          initialDocId={selectedState?.docId}
          onBack={() => setSelectedState(null)}
          onSelectSubject={(id) => setSelectedState({ subjectId: id, tab: selectedState?.tab })}
          onOpenNotes={onOpenNotes}
        />
      </Suspense>
    )
  }

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!name.trim()) return
    const created = addSubject(name.trim(), color)
    setName('')
    // Permanece en el listado para poder crear varias asignaturas seguidas
    setJustAdded({ id: created.id, name: created.name })
    setColor(COLORS[(COLORS.indexOf(color) + 1) % COLORS.length])
  }

  const remove = async (id: string, title: string): Promise<void> => {
    const count = notes.filter((n) => n.subjectId === id).length
    const ok = await askConfirm({
      title: `¿Eliminar «${title}»?`,
      description: count
        ? `Se eliminarán su temario y sus documentos PDF vinculados.\nSus ${count} notas se conservarán sin asignatura.`
        : 'Se eliminarán su temario y sus documentos PDF vinculados.',
      confirmLabel: 'Eliminar asignatura'
    })
    if (ok) {
      deleteSubject(id)
      if (justAdded?.id === id) setJustAdded(null)
    }
  }

  const toggleStudy = (id: string): void => {
    if (pomo.running && pomo.subjectId === id) {
      pomo.pause()
      return
    }
    pomo.setSubjectId(id)
    if (pomo.phase !== 'study') pomo.setPhase('study')
    pomo.start()
  }

  return (
    <div className="space-y-5 pb-16">
      <div className="on-wallpaper flex flex-col gap-0.5 px-3 py-2">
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
        {justAdded && (
          <p role="status" className="flex w-full items-center gap-2 text-xs text-muted">
            ✓ «{justAdded.name}» creada. Puedes añadir más o
            <button
              type="button"
              onClick={() => setSelectedState({ subjectId: justAdded.id })}
              className="flex items-center gap-1 font-semibold text-accent-strong hover:underline"
            >
              abrirla <ArrowRight size={12} />
            </button>
          </p>
        )}
      </form>

      {subjects.length === 0 && (
        <p className="glass p-8 text-center text-sm text-muted">
          Aún no hay asignaturas. Crea la primera arriba 🌱
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {subjects.map((s) => {
          const counts = topicCounts(s)
          const exam = nextExamBySubject.get(s.id)
          const examDays = exam ? daysLeft(exam.date) : null
          const noteCount = stats.noteCount.get(s.id) ?? 0
          const minutes = stats.minutes.get(s.id) ?? 0
          const studying = pomo.running && pomo.subjectId === s.id
          return (
            <motion.article
              key={s.id}
              layout
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              onMouseEnter={preloadSubjectDetail}
              className="glass group relative flex flex-col justify-between gap-4 overflow-hidden p-5 transition-all duration-200 focus-within:border-accent hover:-translate-y-0.5 hover:border-accent hover:shadow-lg"
            >
              <div
                className="absolute top-0 right-0 left-0 h-1.5"
                style={{ backgroundColor: s.color }}
              />

              <header className="flex items-center justify-between gap-2.5 pt-1">
                {/* El botón del título se estira sobre toda la tarjeta (clic en cualquier parte abre) */}
                <button
                  type="button"
                  onClick={() => setSelectedState({ subjectId: s.id })}
                  aria-label={`Abrir ${s.name} (${s.progress}% de progreso)`}
                  className="flex min-w-0 items-center gap-2.5 text-left after:absolute after:inset-0 after:content-['']"
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full shadow-2xs"
                    style={{ background: s.color }}
                  />
                  <h2 className="truncate text-base font-semibold text-ink transition group-hover:text-accent-strong">
                    {s.name}
                  </h2>
                </button>

                <div className="relative z-10 flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => toggleStudy(s.id)}
                    aria-label={
                      studying ? `Pausar Pomodoro de ${s.name}` : `Estudiar ${s.name} con Pomodoro`
                    }
                    title={studying ? 'Estudiando ahora (pausar)' : 'Estudiar con Pomodoro'}
                    className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                      studying
                        ? 'bg-accent text-bg'
                        : 'bg-accent-soft text-accent-strong hover:bg-accent hover:text-bg'
                    }`}
                  >
                    {studying ? <Pause size={13} /> : <Play size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(s.id, s.name)}
                    aria-label="Eliminar asignatura"
                    title="Eliminar asignatura"
                    className="rounded-lg p-1 text-muted opacity-80 transition group-focus-within:opacity-100 group-hover:opacity-100 hover:text-red-400 focus-visible:opacity-100 sm:opacity-0"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </header>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                {exam && examDays !== null && (
                  <span
                    className="flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 font-semibold text-accent-strong"
                    title={exam.title}
                  >
                    <GraduationCap size={11} />
                    <span className="max-w-32 truncate">{exam.title}</span> · {daysLabel(examDays)}
                  </span>
                )}
                {counts.total > 0 && (
                  <span className="flex items-center gap-1 rounded-full bg-surface-strong/70 px-2 py-0.5">
                    <ListChecks size={11} /> {counts.completed}/{counts.total} temas
                  </span>
                )}
                {noteCount > 0 && (
                  <span className="flex items-center gap-1 rounded-full bg-surface-strong/70 px-2 py-0.5">
                    <StickyNote size={11} /> {noteCount}
                  </span>
                )}
                {minutes > 0 && (
                  <span className="flex items-center gap-1 rounded-full bg-surface-strong/70 px-2 py-0.5">
                    <Clock size={11} /> {formatMinutes(minutes)}
                  </span>
                )}
              </div>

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
          )
        })}
      </div>
    </div>
  )
}
