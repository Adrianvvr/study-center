import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  Bell,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Pencil,
  Plus,
  Trash2,
  X
} from 'lucide-react'
import type { AgendaTask, Reminder } from '../../shared/types'
import {
  useAgenda,
  useDataActions,
  useReminders,
  useSessions,
  useSubjects
} from '../../context/DataContext'
import { daysLabel, daysLeft, formatDetailDate, formatMinutes } from '../../lib/dates'
import { isExamReminder } from '../../lib/exams'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import { useTodayIso } from '../../hooks/useTodayIso'
import { postponeTargetIso, sortDayReminders, stepIso } from './agendaUtils'
import DayNoteTextarea from './DayNoteTextarea'

/* ============================================================================
 * Modal rápido para añadir un Examen o Recordatorio (vinculado a Recordatorios)
 * ============================================================================ */
export function QuickExamModal({
  initialIso,
  defaultSubjectId,
  onClose,
  onSave
}: {
  initialIso: string
  defaultSubjectId: string
  onClose: () => void
  onSave: (r: Omit<Reminder, 'id' | 'done'>) => void
}): React.JSX.Element {
  const subjects = useSubjects()
  const [kind, setKind] = useState<'exam' | 'reminder'>('exam')
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(initialIso)
  const [time, setTime] = useState('')
  const [subjectId, setSubjectId] = useState(defaultSubjectId)
  const dialogRef = useRef<HTMLFormElement>(null)
  const fieldId = useId()

  useDialogA11y(true, onClose, dialogRef)

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!title.trim() || !date) return
    onSave({
      title: title.trim(),
      date,
      time: time || null,
      isExam: kind === 'exam',
      subjectId: subjectId || null
    })
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))] backdrop-blur-sm"
    >
      <motion.form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${fieldId}-title`}
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        className="glass w-full max-w-md space-y-4 bg-surface-strong p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3
            id={`${fieldId}-title`}
            className="flex items-center gap-2 text-base font-bold text-ink"
          >
            {kind === 'exam' ? (
              <GraduationCap size={18} className="text-accent-strong" />
            ) : (
              <Bell size={18} className="text-accent-strong" />
            )}
            <span>{kind === 'exam' ? 'Nuevo examen en la Agenda' : 'Nuevo recordatorio'}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1 text-muted hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        {/* Selector Examen vs Entrega/Recordatorio */}
        <div
          role="group"
          aria-label="Tipo de elemento"
          className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-bg/40 p-1"
        >
          <button
            type="button"
            aria-pressed={kind === 'exam'}
            onClick={() => setKind('exam')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
              kind === 'exam' ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
            }`}
          >
            <GraduationCap size={14} /> Examen
          </button>
          <button
            type="button"
            aria-pressed={kind === 'reminder'}
            onClick={() => setKind('reminder')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
              kind === 'reminder' ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
            }`}
          >
            <Bell size={14} /> Entrega / Tarea
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor={`${fieldId}-name`}
              className="mb-1 block text-xs font-medium text-muted"
            >
              Título
            </label>
            <input
              id={`${fieldId}-name`}
              data-autofocus
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === 'exam'
                  ? 'Ej. Parcial de Anatomía T1–T5'
                  : 'Ej. Entregar memoria de prácticas'
              }
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={`${fieldId}-date`}
                className="mb-1 block text-xs font-medium text-muted"
              >
                Fecha
              </label>
              <input
                id={`${fieldId}-date`}
                type="date"
                value={date}
                required
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
              />
            </div>
            <div>
              <label
                htmlFor={`${fieldId}-time`}
                className="mb-1 block text-xs font-medium text-muted"
              >
                Hora (opcional)
              </label>
              <input
                id={`${fieldId}-time`}
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`${fieldId}-subj`}
              className="mb-1 block text-xs font-medium text-muted"
            >
              Asignatura
            </label>
            <select
              id={`${fieldId}-subj`}
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
            >
              <option value="">Sin asignatura específica</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="rounded-xl bg-accent-soft/50 px-3 py-2 text-[11px] text-muted">
          ✨ Se vinculará automáticamente con el panel de <strong>Recordatorios</strong> y con el
          aviso de <strong>Inicio</strong>.
        </p>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-surface px-4 py-2 text-xs font-medium text-muted hover:text-ink"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!title.trim() || !date}
            className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-bg transition hover:opacity-90 disabled:opacity-45"
          >
            Guardar
          </button>
        </div>
      </motion.form>
    </motion.div>
  )
}

/* ============================================================================
 * Modal de Detalle del Día (modo ampliado / foco total)
 * ============================================================================ */
export function DayDetailModal({
  iso,
  onClose,
  onNavigateDay,
  onMoveTask
}: {
  iso: string
  onClose: () => void
  onNavigateDay: (nextIso: string) => void
  onMoveTask: (fromIso: string, taskId: string, toIso: string) => void
}): React.JSX.Element {
  const subjects = useSubjects()
  const reminders = useReminders()
  const sessions = useSessions()
  const agenda = useAgenda()
  const { addReminder, updateReminder, deleteReminder, updateAgendaDay } = useDataActions()
  const todayIso = useTodayIso()

  const [newTaskText, setNewTaskText] = useState('')
  const [newRemTitle, setNewRemTitle] = useState('')
  const [newRemTime, setNewRemTime] = useState('')
  const [newRemSubject, setNewRemSubject] = useState('')
  const [newRemIsExam, setNewRemIsExam] = useState(true)
  const [editingRemId, setEditingRemId] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const titleId = useId()

  useDialogA11y(true, onClose, dialogRef)

  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects])
  const entry = agenda[iso] ?? { text: '', tasks: [] }
  const tasks = entry.tasks ?? []
  const dayRems = useMemo(
    () => sortDayReminders(reminders.filter((r) => r.date === iso)),
    [reminders, iso]
  )
  const studiedMin = useMemo(() => {
    let sum = 0
    for (const s of sessions) if (s.date === iso) sum += s.minutes
    return sum
  }, [sessions, iso])
  const postponeInfo = useMemo(() => postponeTargetIso(iso, todayIso), [iso, todayIso])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      const typing =
        !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === 'ArrowLeft') onNavigateDay(stepIso(iso, -1))
        else if (e.key === 'ArrowRight') onNavigateDay(stepIso(iso, 1))
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [iso, onNavigateDay])

  const fullLabel = formatDetailDate(iso)

  const addTask = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!newTaskText.trim()) return
    const item: AgendaTask = {
      id: crypto.randomUUID(),
      text: newTaskText.trim(),
      done: false
    }
    updateAgendaDay(iso, (prev) => ({ tasks: [...(prev.tasks ?? []), item] }))
    setNewTaskText('')
  }

  const addDayReminder = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!newRemTitle.trim()) return
    addReminder({
      title: newRemTitle.trim(),
      date: iso,
      time: newRemTime || null,
      isExam: newRemIsExam,
      subjectId: newRemSubject || null
    })
    setNewRemTitle('')
    setNewRemTime('')
  }

  const dLeft = daysLeft(iso)

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-xs sm:p-6"
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 16, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="glass flex max-h-full w-full max-w-2xl flex-col overflow-hidden bg-surface-strong shadow-2xl sm:max-h-[90dvh]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateDay(stepIso(iso, -1))}
              aria-label="Día anterior"
              title="Día anterior (←)"
              className="rounded-lg border border-line p-1.5 text-muted hover:text-ink"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => onNavigateDay(stepIso(iso, 1))}
              aria-label="Día siguiente"
              title="Día siguiente (→)"
              className="rounded-lg border border-line p-1.5 text-muted hover:text-ink"
            >
              <ChevronRight size={16} />
            </button>
            <div className="ml-1">
              <h2 id={titleId} className="text-base font-bold text-ink sm:text-lg">
                {fullLabel}
              </h2>
              <p className="flex items-center gap-2 text-xs text-muted">
                {dLeft !== null && <span>{daysLabel(dLeft)}</span>}
                {studiedMin > 0 && <span>· ⏱ {formatMinutes(studiedMin)} estudiadas</span>}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle"
            className="rounded-xl p-1.5 text-muted hover:bg-accent-soft hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {/* 1. Exámenes y Recordatorios vinculados */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-accent-strong uppercase">
                <GraduationCap size={14} /> Exámenes y Recordatorios
              </h3>
              <span className="text-[11px] text-muted">{dayRems.length} en este día</span>
            </div>

            {dayRems.length > 0 && (
              <ul className="space-y-2">
                {dayRems.map((r) => {
                  const exam = isExamReminder(r)
                  const sub = r.subjectId ? subjectById.get(r.subjectId) : undefined
                  if (editingRemId === r.id) {
                    return (
                      <ReminderInlineEditor
                        key={r.id}
                        reminder={r}
                        onClose={() => setEditingRemId(null)}
                      />
                    )
                  }

                  return (
                    <li
                      key={r.id}
                      className={`flex flex-wrap items-center gap-2.5 rounded-xl border p-2.5 text-xs ${
                        exam ? 'border-accent/60 bg-accent-soft/60' : 'border-line bg-surface'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => updateReminder(r.id, { done: !r.done })}
                        aria-label={`${r.done ? 'Marcar pendiente' : 'Marcar completado'}: ${r.title}`}
                        aria-pressed={r.done}
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          r.done
                            ? 'border-accent bg-accent text-bg'
                            : 'border-muted hover:border-accent'
                        }`}
                      >
                        {r.done && <Check size={12} />}
                      </button>

                      {exam ? (
                        <GraduationCap size={15} className="shrink-0 text-accent-strong" />
                      ) : (
                        <Bell size={14} className="shrink-0 text-muted" />
                      )}

                      <div className="min-w-[10rem] flex-1">
                        <p
                          className={`font-semibold text-ink ${r.done ? 'line-through opacity-60' : ''}`}
                        >
                          {r.time ? `${r.time} · ` : ''}
                          {r.title}
                        </p>
                        {sub && (
                          <span className="inline-flex max-w-full items-center gap-1 text-[11px] text-muted">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ background: sub.color }}
                            />
                            <span className="truncate">{sub.name}</span>
                          </span>
                        )}
                      </div>

                      {exam && (
                        <label className="flex items-center gap-1 text-[11px] text-muted">
                          <span>Nota:</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="10"
                            placeholder="—"
                            value={r.grade ?? ''}
                            onChange={(e) => {
                              const val = e.target.value
                              updateReminder(r.id, {
                                grade: val === '' ? null : Number(val)
                              })
                            }}
                            className="w-12 rounded-lg border border-line bg-surface-strong px-1.5 py-0.5 text-center text-xs font-semibold text-ink outline-none focus:border-accent"
                          />
                        </label>
                      )}

                      <button
                        type="button"
                        onClick={() => setEditingRemId(r.id)}
                        title="Editar"
                        aria-label={`Editar ${r.title}`}
                        className="rounded-lg p-1 text-muted hover:text-ink"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteReminder(r.id)}
                        title="Eliminar (también se borra de Recordatorios)"
                        aria-label={`Eliminar ${r.title}`}
                        className="rounded-lg p-1 text-muted hover:text-red-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}

            <form
              onSubmit={addDayReminder}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line bg-bg/25 p-2.5"
            >
              <button
                type="button"
                aria-pressed={newRemIsExam}
                onClick={() => setNewRemIsExam((v) => !v)}
                title="Alternar entre Examen o Recordatorio normal"
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  newRemIsExam ? 'bg-accent text-bg' : 'bg-surface text-muted hover:text-ink'
                }`}
              >
                {newRemIsExam ? <GraduationCap size={13} /> : <Bell size={13} />}
                <span>{newRemIsExam ? 'Examen' : 'Recordatorio'}</span>
              </button>
              <input
                value={newRemTitle}
                onChange={(e) => setNewRemTitle(e.target.value)}
                placeholder={
                  newRemIsExam ? 'Añadir examen este día…' : 'Añadir entrega o recordatorio…'
                }
                aria-label={newRemIsExam ? 'Título del examen' : 'Título del recordatorio'}
                className="min-w-40 flex-1 rounded-lg border border-line bg-surface-strong px-2.5 py-1.5 text-xs outline-none focus:border-accent"
              />
              <input
                type="time"
                value={newRemTime}
                onChange={(e) => setNewRemTime(e.target.value)}
                title="Hora opcional"
                aria-label="Hora opcional"
                className="w-22 rounded-lg border border-line bg-surface-strong px-2 py-1.5 text-xs outline-none focus:border-accent"
              />
              <select
                value={newRemSubject}
                onChange={(e) => setNewRemSubject(e.target.value)}
                aria-label="Asignatura"
                className="max-w-36 rounded-lg border border-line bg-surface-strong px-2 py-1.5 text-xs outline-none focus:border-accent"
              >
                <option value="">Asignatura…</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={!newRemTitle.trim()}
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-bg transition hover:opacity-90 disabled:opacity-40"
              >
                Añadir
              </button>
            </form>
          </div>

          {/* 2. Checklist de objetivos */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold tracking-wide text-muted uppercase">
              Objetivos del día
            </h3>
            {tasks.length > 0 && (
              <ul className="space-y-1.5">
                {tasks.map((t) => (
                  <li
                    key={t.id}
                    className="group flex items-center gap-2 rounded-lg bg-bg/25 px-2.5 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        updateAgendaDay(iso, (prev) => ({
                          tasks: (prev.tasks ?? []).map((x) =>
                            x.id === t.id ? { ...x, done: !x.done } : x
                          )
                        }))
                      }
                      aria-label={`${t.done ? 'Marcar pendiente' : 'Marcar completado'}: ${t.text}`}
                      aria-pressed={t.done}
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        t.done ? 'border-accent bg-accent text-bg' : 'border-line'
                      }`}
                    >
                      {t.done && <Check size={10} />}
                    </button>
                    <span className={`flex-1 ${t.done ? 'text-muted line-through' : 'text-ink'}`}>
                      {t.text}
                    </span>
                    {!t.done && (
                      <button
                        type="button"
                        onClick={() => onMoveTask(iso, t.id, postponeInfo.targetIso)}
                        title={postponeInfo.label}
                        aria-label={`${postponeInfo.label}: ${t.text}`}
                        className="rounded p-0.5 text-muted transition hover:text-accent-strong"
                      >
                        <ArrowRight size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        updateAgendaDay(iso, (prev) => ({
                          tasks: (prev.tasks ?? []).filter((x) => x.id !== t.id)
                        }))
                      }
                      aria-label={`Eliminar objetivo: ${t.text}`}
                      className="text-muted hover:text-red-400"
                    >
                      <X size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={addTask} className="flex gap-2">
              <input
                value={newTaskText}
                onChange={(e) => setNewTaskText(e.target.value)}
                placeholder="Nuevo objetivo para este día (pulsa Intro)…"
                aria-label="Nuevo objetivo para este día"
                className="flex-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs outline-none focus:border-accent"
              />
              <button
                type="submit"
                disabled={!newTaskText.trim()}
                className="flex items-center gap-1 rounded-xl bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-strong transition hover:bg-accent hover:text-bg disabled:opacity-40"
              >
                <Plus size={14} /> Añadir
              </button>
            </form>
          </div>

          {/* 3. Planificación y notas del día */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
              <CalendarIcon size={13} /> Planificación y notas del día
            </label>
            <DayNoteTextarea
              iso={iso}
              value={entry.text}
              autoGrow
              rows={5}
              onCommit={(d, val) => updateAgendaDay(d, { text: val })}
              placeholder="Escribe aquí tu planificación del día: bloques de estudio, clases, páginas a resumir, dudas…"
              className="w-full resize-none overflow-hidden rounded-xl border border-line bg-bg/30 p-3 text-sm leading-relaxed text-ink outline-none focus:border-accent focus:bg-surface"
            />
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

/* ============================================================================
 * Editor inline para editar un examen/recordatorio sin salir del día
 * ============================================================================ */
export function ReminderInlineEditor({
  reminder,
  onClose
}: {
  reminder: Reminder
  onClose: () => void
}): React.JSX.Element {
  const subjects = useSubjects()
  const { updateReminder } = useDataActions()
  const [title, setTitle] = useState(reminder.title)
  const [date, setDate] = useState(reminder.date ?? '')
  const [time, setTime] = useState(reminder.time ?? '')
  const [subjectId, setSubjectId] = useState(reminder.subjectId ?? '')
  const [isExam, setIsExam] = useState(isExamReminder(reminder))
  const [grade, setGrade] = useState(
    reminder.grade !== null && reminder.grade !== undefined ? String(reminder.grade) : ''
  )

  const save = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!title.trim() || !date) return
    const parsedGrade = grade.trim() === '' ? null : Number(grade)
    updateReminder(reminder.id, {
      title: title.trim(),
      date,
      time: time || null,
      isExam,
      subjectId: subjectId || null,
      grade:
        isExam && parsedGrade !== null && Number.isFinite(parsedGrade)
          ? Math.min(10, Math.max(0, parsedGrade))
          : null
    })
    onClose()
  }

  return (
    <form
      onSubmit={save}
      className="space-y-2 rounded-xl border border-accent bg-surface p-3 text-xs"
    >
      <div className="flex flex-wrap gap-2">
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="Título"
          className="min-w-36 flex-1 rounded-lg border border-line bg-surface-strong px-2.5 py-1.5 outline-none focus:border-accent"
        />
        <button
          type="button"
          onClick={() => setIsExam((v) => !v)}
          className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold ${
            isExam ? 'bg-accent text-bg' : 'bg-accent-soft text-muted'
          }`}
        >
          {isExam ? <GraduationCap size={12} /> : <Bell size={12} />}
          {isExam ? 'Examen' : 'Entrega'}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Fecha"
          className="rounded-lg border border-line bg-surface-strong px-2 py-1 outline-none focus:border-accent"
        />
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          aria-label="Hora"
          className="rounded-lg border border-line bg-surface-strong px-2 py-1 outline-none focus:border-accent"
        />
        <select
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          aria-label="Asignatura"
          className="min-w-28 flex-1 rounded-lg border border-line bg-surface-strong px-2 py-1 outline-none focus:border-accent"
        >
          <option value="">Sin asignatura</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {isExam && (
          <input
            type="number"
            step="0.1"
            min="0"
            max="10"
            placeholder="Nota"
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
            aria-label="Nota del examen"
            className="w-16 rounded-lg border border-line bg-surface-strong px-2 py-1 text-center outline-none focus:border-accent"
          />
        )}
      </div>
      <div className="flex justify-end gap-1.5">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-surface-strong px-2.5 py-1 text-muted hover:text-ink"
        >
          Cancelar
        </button>
        <button
          type="submit"
          className="rounded-lg bg-accent px-3 py-1 font-semibold text-bg hover:opacity-90"
        >
          Guardar
        </button>
      </div>
    </form>
  )
}
