import { useMemo, useState } from 'react'
import {
  BookOpen,
  CalendarClock,
  Check,
  FileText,
  Flame,
  ListChecks,
  NotebookPen,
  Play,
  Plus,
  Timer,
  X
} from 'lucide-react'
import {
  useAgenda,
  useDataActions,
  useNotes,
  useReminders,
  useSessions,
  useSubjects
} from '../context/DataContext'
import { usePomodoro } from '../context/PomodoroContext'
import {
  addDays,
  daysLabel,
  daysLeft,
  formatFullDate,
  formatLongDate,
  formatMinutes
} from '../lib/dates'
import { isExamReminder } from '../lib/exams'
import { getNoteDisplay } from '../lib/notes'
import StudyStats from '../components/subjects/StudyStats'
import type { PageId } from '../lib/nav'
import type { SubjectOpenOpts } from '../components/layout/CommandPalette'
import { useSettings } from '../context/SettingsContext'
import { useTodayIso } from '../hooks/useTodayIso'

function greeting(): string {
  const h = new Date().getHours()
  if (h < 6) return 'Buenas noches'
  if (h < 13) return 'Buenos días'
  if (h < 21) return 'Buenas tardes'
  return 'Buenas noches'
}

/** Racha de días consecutivos estudiando (se mantiene viva hoy aunque aún no hayas empezado). */
function computeStreak(dates: Iterable<string>, today: string): number {
  const studiedDays = new Set(dates)
  let cursor = studiedDays.has(today) ? today : addDays(-1, today)
  let streak = 0
  while (studiedDays.has(cursor)) {
    streak++
    cursor = addDays(-1, cursor)
  }
  return streak
}

export default function HomePage({
  onNavigate,
  onOpenSubject,
  onOpenNotes
}: {
  onNavigate: (p: PageId) => void
  onOpenSubject?: (subjectId: string, opts?: SubjectOpenOpts) => void
  onOpenNotes?: (opts?: { noteId?: string; subjectId?: string }) => void
}): React.JSX.Element {
  const subjects = useSubjects()
  const notes = useNotes()
  const reminders = useReminders()
  const sessions = useSessions()
  const agenda = useAgenda()
  const { updateReminder, updateAgendaDay } = useDataActions()
  const { settings } = useSettings()
  const pomo = usePomodoro()
  const [todayTaskDraft, setTodayTaskDraft] = useState('')

  const name = settings.userName?.trim()
  const todayIso = useTodayIso()
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects])

  const lastSubject = useMemo(() => {
    try {
      const id = localStorage.getItem('study-center:last-subject')
      if (id && subjectMap.has(id)) return subjectMap.get(id)!
    } catch {
      /* ignore */
    }
    return subjects[0]
  }, [subjects, subjectMap])

  const lastPdf = useMemo(() => {
    try {
      const raw = localStorage.getItem('study-center:last-pdf')
      if (!raw) return null
      const parsed = JSON.parse(raw) as { subjectId?: string; docId?: string; name?: string }
      if (parsed.subjectId && parsed.docId && parsed.name && subjectMap.has(parsed.subjectId)) {
        return { subjectId: parsed.subjectId, docId: parsed.docId, name: parsed.name }
      }
    } catch {
      /* ignore */
    }
    return null
  }, [subjectMap])

  const recentNote = useMemo(() => {
    let best = notes[0]
    for (let i = 1; i < notes.length; i++) {
      if (notes[i].updatedAt > best.updatedAt) best = notes[i]
    }
    return best
  }, [notes])

  const todayMin = useMemo(() => {
    let sum = 0
    for (const s of sessions) if (s.date === todayIso) sum += s.minutes
    return sum
  }, [sessions, todayIso])

  const streak = useMemo(() => {
    const studiedDays = new Set<string>()
    for (const s of sessions) if (s.minutes > 0) studiedDays.add(s.date)
    return computeStreak(studiedDays, todayIso)
  }, [sessions, todayIso])

  const upcomingExamsList = useMemo(
    () =>
      reminders
        .filter((r) => isExamReminder(r) && !r.done && (daysLeft(r.date) ?? -1) >= 0)
        .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '')),
    [reminders]
  )
  const nextExam = upcomingExamsList[0]
  const avg = useMemo(
    () =>
      subjects.length
        ? Math.round(subjects.reduce((s, x) => s + x.progress, 0) / subjects.length)
        : 0,
    [subjects]
  )

  // Resumen accionable de HOY (sincronizado con Agenda y Recordatorios)
  const todayEntry = agenda[todayIso]
  const todayTasks = todayEntry?.tasks ?? []
  const todayNote = todayEntry?.text?.trim() ?? ''
  const todayReminders = useMemo(
    () =>
      reminders.filter((r) => {
        if (isExamReminder(r)) return r.date === todayIso && !r.done
        const d = daysLeft(r.date)
        return d !== null && (d === 0 || (d < 0 && !r.done))
      }),
    [reminders, todayIso]
  )

  const handleAddTodayTask = (e: React.FormEvent): void => {
    e.preventDefault()
    const clean = todayTaskDraft.trim()
    if (!clean) return
    updateAgendaDay(todayIso, (prev) => ({
      tasks: [...(prev.tasks ?? []), { id: crypto.randomUUID(), text: clean, done: false }]
    }))
    setTodayTaskDraft('')
  }

  return (
    <div className="space-y-4 pb-8 sm:space-y-5 sm:pb-14">
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="on-wallpaper min-w-0 max-w-full px-3 py-1.5 sm:py-2">
          <h1 className="break-words text-xl font-semibold sm:text-3xl">
            {greeting()}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="mt-0.5 text-xs text-muted sm:text-sm">
            Hoy es un buen día para avanzar un poquito más.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {streak > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('pomodoro')}
              title="Días consecutivos completando al menos un Pomodoro"
              className="glass flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-accent-strong transition hover:-translate-y-0.5"
            >
              <Flame size={16} className="text-amber-400" />
              <span>
                {streak} {streak === 1 ? 'día en racha' : 'días en racha'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => (pomo.running ? onNavigate('pomodoro') : pomo.start())}
            className="glass flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-accent-strong transition hover:-translate-y-0.5 hover:border-accent"
          >
            {pomo.running ? <Timer size={15} /> : <Play size={14} />}
            <span>{pomo.running ? 'Pomodoro en marcha' : 'Empezar Pomodoro'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <Stat
          label="Estudiado hoy"
          value={formatMinutes(todayMin)}
          onClick={() => onNavigate('pomodoro')}
        />
        <Stat label="Asignaturas" value={subjects.length} onClick={() => onNavigate('subjects')} />
        <Stat label="Notas" value={notes.length} onClick={() => onNavigate('notes')} />
        <Stat label="Progreso medio" value={`${avg}%`} onClick={() => onNavigate('subjects')} />
      </div>

      {(lastSubject || lastPdf || recentNote) && (
        <div className="on-wallpaper flex max-w-full flex-wrap items-center gap-2 px-3 py-2 text-xs">
          <span className="font-medium text-muted">Continuar donde lo dejaste:</span>
          {lastSubject && onOpenSubject && (
            <button
              type="button"
              onClick={() => onOpenSubject(lastSubject.id)}
              className="glass flex max-w-full min-w-0 items-center gap-2 px-3 py-1.5 font-medium text-ink transition hover:-translate-y-0.5 hover:border-accent"
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: lastSubject.color }}
              />
              <BookOpen size={13} className="shrink-0 text-accent-strong" />
              <span className="truncate">{lastSubject.name}</span>
              <span className="shrink-0 text-muted">({lastSubject.progress}%)</span>
            </button>
          )}
          {lastPdf && onOpenSubject && (
            <button
              type="button"
              onClick={() =>
                onOpenSubject(lastPdf.subjectId, { tab: 'docs', docId: lastPdf.docId })
              }
              className="glass flex max-w-full min-w-0 items-center gap-1.5 px-3 py-1.5 font-medium text-ink transition hover:-translate-y-0.5 hover:border-accent"
            >
              <FileText size={13} className="shrink-0 text-accent-strong" />
              <span className="max-w-48 truncate">{lastPdf.name}</span>
            </button>
          )}
          {recentNote && onOpenNotes && (
            <button
              type="button"
              onClick={() => onOpenNotes({ noteId: recentNote.id })}
              className="glass flex max-w-full min-w-0 items-center gap-1.5 px-3 py-1.5 font-medium text-ink transition hover:-translate-y-0.5 hover:border-accent"
            >
              <NotebookPen size={13} className="shrink-0 text-accent-strong" />
              <span className="max-w-48 truncate">{getNoteDisplay(recentNote).heading}</span>
            </button>
          )}
        </div>
      )}

      {/* Bloque principal accionable en 2 columnas equilibradas: Plan de hoy + Exámenes */}
      <div className="grid items-start gap-3.5 sm:gap-4 lg:grid-cols-[1.45fr_1fr]">
        {/* Panel accionable: Tu plan de hoy (conectado en vivo con la Agenda y Recordatorios) */}
        <section className="glass min-w-0 space-y-3 p-3.5 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <ListChecks size={18} className="shrink-0 text-accent-strong" />
              <h2 className="truncate text-sm font-semibold text-ink">
                Tu plan de hoy ·{' '}
                <span className="font-normal text-muted">{formatLongDate(todayIso)}</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('agenda')}
              className="shrink-0 whitespace-nowrap text-xs font-medium text-accent-strong hover:underline"
            >
              Editar en Agenda →
            </button>
          </div>

          {todayNote && (
            <p className="rounded-xl border border-line/60 bg-surface-strong/50 px-3 py-2 text-xs leading-relaxed whitespace-pre-line text-ink [overflow-wrap:anywhere]">
              {todayNote}
            </p>
          )}

          {(todayReminders.length > 0 || todayTasks.length > 0) && (
            <ul className="space-y-1.5">
              {todayReminders.map((r) => {
                const d = daysLeft(r.date)
                const sub = r.subjectId ? subjectMap.get(r.subjectId) : undefined
                return (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-strong/60 px-3 py-1.5 text-xs sm:flex-nowrap sm:gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => updateReminder(r.id, { done: !r.done })}
                      aria-pressed={r.done}
                      aria-label={`Marcar «${r.title}» como ${r.done ? 'pendiente' : 'hecho'}`}
                      title={r.done ? 'Marcar como pendiente' : 'Marcar como hecho'}
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        r.done
                          ? 'border-accent bg-accent text-bg'
                          : 'border-muted hover:border-accent'
                      }`}
                    >
                      {r.done && <Check size={10} />}
                    </button>
                    <span
                      className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${r.done ? 'text-muted line-through' : 'font-medium text-ink'}`}
                    >
                      {r.time ? `${r.time} · ` : ''}
                      {r.title}
                    </span>
                    {sub && (
                      <button
                        type="button"
                        onClick={() => onOpenSubject?.(sub.id)}
                        className="max-w-36 shrink-0 truncate rounded-full px-1.5 py-0.2 text-[10px] font-semibold text-gray-900 transition hover:opacity-85"
                        style={{ backgroundColor: sub.color }}
                      >
                        {sub.name}
                      </button>
                    )}
                    {d !== null && d < 0 && !r.done && (
                      <span className="rounded bg-red-500/15 px-1.5 py-0.2 text-[10px] font-semibold text-red-400">
                        vencido
                      </span>
                    )}
                  </li>
                )
              })}

              {todayTasks.map((t) => (
                <li
                  key={t.id}
                  className="group flex min-w-0 items-center gap-2.5 rounded-xl bg-surface/60 px-3 py-1.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() =>
                      updateAgendaDay(todayIso, (prev) => ({
                        tasks: (prev.tasks ?? []).map((x) =>
                          x.id === t.id ? { ...x, done: !x.done } : x
                        )
                      }))
                    }
                    aria-pressed={t.done}
                    aria-label={`Marcar «${t.text}» como ${t.done ? 'pendiente' : 'hecha'}`}
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      t.done ? 'border-accent bg-accent text-bg' : 'border-line hover:border-accent'
                    }`}
                  >
                    {t.done && <Check size={10} />}
                  </button>
                  <span className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${t.done ? 'text-muted line-through' : 'text-ink'}`}>
                    {t.text}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateAgendaDay(todayIso, (prev) => ({
                        tasks: (prev.tasks ?? []).filter((x) => x.id !== t.id)
                      }))
                    }
                    title="Eliminar tarea"
                    aria-label={`Eliminar tarea «${t.text}»`}
                    className="shrink-0 rounded p-0.5 text-muted opacity-80 transition group-hover:opacity-100 group-focus-within:opacity-100 hover:text-red-400 focus-visible:opacity-100 sm:opacity-0"
                  >
                    <X size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={handleAddTodayTask} className="flex gap-2">
            <input
              value={todayTaskDraft}
              onChange={(e) => setTodayTaskDraft(e.target.value)}
              placeholder="+ Añadir objetivo para hoy (se guarda en tu Agenda)…"
              aria-label="Añadir objetivo para hoy"
              className="min-w-0 flex-1 rounded-xl border border-line bg-surface-strong px-3 py-1.5 text-xs outline-none focus:border-accent"
            />
            {todayTaskDraft.trim() && (
              <button
                type="submit"
                className="flex items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-bg"
              >
                <Plus size={13} /> Añadir
              </button>
            )}
          </form>
        </section>

        {/* Próximos exámenes */}
        <section className="glass min-w-0 space-y-3 p-3.5 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarClock size={18} className="shrink-0 text-accent-strong" />
              <h2 className="text-sm font-semibold text-ink">Próximos exámenes</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('agenda')}
              className="shrink-0 rounded-xl bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
            >
              Ver Agenda →
            </button>
          </div>

          {upcomingExamsList.length > 0 ? (
            <div className="space-y-2.5">
              {nextExam && nextExam.date && (
                <div className="rounded-xl border border-accent/35 bg-accent-soft/25 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <strong className="min-w-0 text-sm text-ink [overflow-wrap:anywhere]">{nextExam.title}</strong>
                    <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-bg">
                      {daysLabel(daysLeft(nextExam.date) ?? 0)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-muted">
                    <span>
                      {formatFullDate(nextExam.date)}
                      {nextExam.time ? ` · ${nextExam.time}` : ''}
                    </span>
                    {nextExam.subjectId && subjectMap.has(nextExam.subjectId) && (
                      <button
                        type="button"
                        onClick={() => onOpenSubject?.(nextExam.subjectId!)}
                        className="max-w-40 truncate rounded-full bg-surface-strong px-2 py-0.2 text-[10px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
                      >
                        {subjectMap.get(nextExam.subjectId)?.name}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {upcomingExamsList.length > 1 && (
                <ul className="space-y-1.5 text-xs text-muted">
                  {upcomingExamsList.slice(1, 5).map((ex) => {
                    const sub = ex.subjectId ? subjectMap.get(ex.subjectId) : undefined
                    return (
                      <li
                        key={ex.id}
                        className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-surface-strong/50 px-2.5 py-1.5"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <span className="truncate font-medium text-ink">{ex.title}</span>
                          {sub && (
                            <button
                              type="button"
                              onClick={() => onOpenSubject?.(sub.id)}
                              className="max-w-40 shrink-0 truncate rounded-full bg-accent-soft px-1.5 py-0.2 text-[10px] font-medium text-accent-strong transition hover:bg-accent hover:text-bg"
                            >
                              {sub.name}
                            </button>
                          )}
                        </div>
                        {ex.date && (
                          <span className="shrink-0 text-[11px]">
                            {formatFullDate(ex.date)} ({daysLabel(daysLeft(ex.date) ?? 0)})
                          </span>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
              No hay exámenes próximos. Añádelos en la Agenda o desde cada asignatura.
            </p>
          )}
        </section>
      </div>

      <StudyStats onOpenSubject={onOpenSubject} />
    </div>
  )
}

function Stat({
  label,
  value,
  onClick
}: {
  label: string
  value: string | number
  onClick: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className="glass px-4 py-3.5 text-left transition hover:-translate-y-0.5 hover:border-accent/60"
    >
      <p className="text-2xl font-semibold text-accent-strong tabular-nums">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </button>
  )
}
