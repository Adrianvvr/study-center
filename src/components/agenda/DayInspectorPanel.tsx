import { memo, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  Bell,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Expand,
  GraduationCap,
  GripVertical,
  ListChecks,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X
} from 'lucide-react'
import type { AgendaTask, Reminder } from '../../shared/types'
import type { FullSubject } from '../../lib/subjects'
import {
  daysLabel,
  daysLeft,
  formatDetailDate,
  formatFullDate,
  formatMinutes
} from '../../lib/dates'
import { isExamReminder } from '../../lib/exams'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import {
  detectUnlinkedExamLine,
  postponeTargetIso,
  setReminderDrag,
  setTaskDrag,
  stepIso
} from './agendaUtils'
import DayNoteTextarea from './DayNoteTextarea'
import QuickTaskInput from './QuickTaskInput'
import { ReminderInlineEditor } from './AgendaModals'

export interface DayInspectorProps {
  iso: string
  todayIso: string
  dayRems: Reminder[]
  text: string
  tasks: AgendaTask[]
  studied: number
  subjects: FullSubject[]
  subjectById: Map<string, FullSubject>
  defaultSubjectId: string
  onStepDay: (nextIso: string) => void
  onExpand: (iso: string) => void
  onAddReminder: (r: Omit<Reminder, 'id' | 'done'>) => void
  onUpdateReminder: (id: string, patch: Partial<Omit<Reminder, 'id'>>) => void
  onDeleteReminder: (id: string) => void
  onAddTask: (iso: string, text: string) => void
  onToggleTask: (iso: string, taskId: string) => void
  onDeleteTask: (iso: string, taskId: string) => void
  onMoveTask: (fromIso: string, taskId: string, toIso: string) => void
  onCommitNote: (iso: string, text: string) => void
  onPromoteExam: (iso: string, title: string) => void
}

function DayInspectorBody({
  iso,
  todayIso,
  dayRems,
  text,
  tasks,
  studied,
  subjects,
  subjectById,
  defaultSubjectId,
  onStepDay,
  onExpand,
  onCloseDrawer,
  onAddReminder,
  onUpdateReminder,
  onDeleteReminder,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onMoveTask,
  onCommitNote,
  onPromoteExam
}: DayInspectorProps & { onCloseDrawer?: () => void }): React.JSX.Element {
  const [addFormOpen, setAddFormOpen] = useState(false)
  const [newIsExam, setNewIsExam] = useState(true)
  const [newTitle, setNewTitle] = useState('')
  const [newTime, setNewTime] = useState('')
  const [newSubject, setNewSubject] = useState(defaultSubjectId)
  const [editingRemId, setEditingRemId] = useState<string | null>(null)

  const fullLabel = formatDetailDate(iso)
  const dLeft = daysLeft(iso)
  const unlinkedExam = useMemo(() => detectUnlinkedExamLine(text, dayRems), [text, dayRems])
  const postponeInfo = useMemo(() => postponeTargetIso(iso, todayIso), [iso, todayIso])

  const totalTasks = tasks.length
  const doneTasks = tasks.reduce((acc, t) => acc + (t.done ? 1 : 0), 0)
  const progressPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0

  const handleSubmitReminder = (e: React.FormEvent): void => {
    e.preventDefault()
    const clean = newTitle.trim()
    if (!clean) return
    onAddReminder({
      title: clean,
      date: iso,
      time: newTime || null,
      isExam: newIsExam,
      subjectId: newSubject || null
    })
    setNewTitle('')
    setNewTime('')
    setAddFormOpen(false)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Cabecera del día seleccionado */}
      <header className="flex items-start justify-between gap-2 border-b border-line/60 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onStepDay(stepIso(iso, -1))}
              title="Día anterior"
              aria-label="Día anterior"
              className="rounded-lg border border-line/70 bg-surface-strong/70 p-1 text-muted transition hover:border-accent/60 hover:text-ink"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => onStepDay(stepIso(iso, 1))}
              title="Día siguiente"
              aria-label="Día siguiente"
              className="rounded-lg border border-line/70 bg-surface-strong/70 p-1 text-muted transition hover:border-accent/60 hover:text-ink"
            >
              <ChevronRight size={14} />
            </button>
            {dLeft !== null && (
              <span
                className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  dLeft === 0
                    ? 'bg-accent text-bg'
                    : 'bg-accent-soft text-accent-strong'
                }`}
              >
                {daysLabel(dLeft)}
              </span>
            )}
            {studied > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-strong px-2 py-0.5 text-[10px] font-medium text-accent-strong">
                <Clock size={10} /> {formatMinutes(studied)}
              </span>
            )}
          </div>
          <h2 className="mt-2 text-sm font-bold text-ink sm:text-base">{fullLabel}</h2>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onExpand(iso)}
            title="Ampliar vista completa del día"
            aria-label="Ampliar vista completa del día"
            className="rounded-lg p-1.5 text-muted transition hover:bg-accent-soft hover:text-accent-strong"
          >
            <Expand size={15} />
          </button>
          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              title="Cerrar panel del día"
              aria-label="Cerrar panel del día"
              className="rounded-lg p-1.5 text-muted transition hover:bg-accent-soft hover:text-ink"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </header>

      {/* Cuerpo desplazable: 1) Exámenes/Recordatorios, 2) Objetivos, 3) Notas */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {/* 1. Exámenes y Recordatorios */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-muted uppercase">
              <GraduationCap size={13} className="text-accent-strong" />
              Exámenes y entregas
              {dayRems.length > 0 && (
                <span className="rounded-full bg-accent-soft px-1.5 py-0.2 text-[10px] text-accent-strong">
                  {dayRems.length}
                </span>
              )}
            </h3>
            <button
              type="button"
              onClick={() => {
                setNewSubject(defaultSubjectId)
                setAddFormOpen((o) => !o)
              }}
              aria-expanded={addFormOpen}
              className="flex items-center gap-1 rounded-lg bg-accent-soft px-2 py-1 text-[11px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
            >
              {addFormOpen ? <X size={11} /> : <Plus size={11} />}
              <span>{addFormOpen ? 'Cerrar' : 'Añadir'}</span>
            </button>
          </div>

          {addFormOpen && (
            <form
              onSubmit={handleSubmitReminder}
              className="space-y-2 rounded-xl border border-accent/45 bg-surface-strong/90 p-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-bg/40 p-0.5">
                <button
                  type="button"
                  aria-pressed={newIsExam}
                  onClick={() => setNewIsExam(true)}
                  className={`flex items-center justify-center gap-1 rounded-md py-1 text-[11px] font-semibold transition ${
                    newIsExam ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
                  }`}
                >
                  <GraduationCap size={12} /> Examen
                </button>
                <button
                  type="button"
                  aria-pressed={!newIsExam}
                  onClick={() => setNewIsExam(false)}
                  className={`flex items-center justify-center gap-1 rounded-md py-1 text-[11px] font-semibold transition ${
                    !newIsExam ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
                  }`}
                >
                  <Bell size={12} /> Entrega
                </button>
              </div>
              <input
                autoFocus
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={newIsExam ? 'Ej. Parcial de Anatomía…' : 'Ej. Entregar memoria…'}
                aria-label="Título"
                className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs outline-none focus:border-accent"
              />
              <div className="flex gap-2">
                <input
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  aria-label="Hora opcional"
                  className="w-24 rounded-lg border border-line bg-surface px-2 py-1 text-xs outline-none focus:border-accent"
                />
                <select
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  aria-label="Asignatura"
                  className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 py-1 text-xs outline-none focus:border-accent"
                >
                  <option value="">Sin asignatura</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => setAddFormOpen(false)}
                  className="rounded-lg px-2.5 py-1 text-[11px] text-muted hover:text-ink"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!newTitle.trim()}
                  className="rounded-lg bg-accent px-3 py-1 text-[11px] font-semibold text-bg transition hover:opacity-90 disabled:opacity-40"
                >
                  Guardar
                </button>
              </div>
            </form>
          )}

          {dayRems.length === 0 ? (
            !addFormOpen && (
              <p className="rounded-xl border border-dashed border-line/70 px-3 py-2.5 text-center text-xs text-muted">
                Sin exámenes ni entregas este día
              </p>
            )
          ) : (
            <ul className="space-y-1.5">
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
                    draggable
                    onDragStart={(e) => setReminderDrag(e, r.id)}
                    title="Arrastra a otro día del calendario para reprogramar"
                    style={
                      exam
                        ? { borderLeftColor: sub?.color ?? 'var(--accent-strong)' }
                        : undefined
                    }
                    className={`group flex items-center gap-2 rounded-xl border p-2.5 text-xs transition ${
                      exam
                        ? 'border-accent/45 border-l-3 bg-accent-soft/50'
                        : 'border-line/70 bg-surface-strong/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onUpdateReminder(r.id, { done: !r.done })}
                      aria-label={`${r.done ? 'Marcar pendiente' : 'Marcar completado'}: ${r.title}`}
                      aria-pressed={r.done}
                      className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition ${
                        r.done
                          ? 'border-accent bg-accent text-bg'
                          : 'border-muted hover:border-accent'
                      }`}
                    >
                      {r.done && <Check size={10} />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate font-semibold text-ink ${
                          r.done ? 'line-through opacity-55' : ''
                        }`}
                      >
                        {r.time ? `${r.time} · ` : ''}
                        {r.title}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                        {sub && (
                          <span className="inline-flex items-center gap-1">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: sub.color }}
                            />
                            <span className="max-w-28 truncate">{sub.name}</span>
                          </span>
                        )}
                        {exam && r.grade !== null && r.grade !== undefined && (
                          <span className="rounded bg-accent px-1.5 py-0.2 text-[10px] font-bold text-bg">
                            Nota: {r.grade}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition group-hover:opacity-100 focus-within:opacity-100 sm:opacity-0">
                      <button
                        type="button"
                        onClick={() => setEditingRemId(r.id)}
                        title="Editar"
                        aria-label={`Editar ${r.title}`}
                        className="rounded-md p-1 text-muted hover:bg-surface hover:text-ink"
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteReminder(r.id)}
                        title="Eliminar"
                        aria-label={`Eliminar ${r.title}`}
                        className="rounded-md p-1 text-muted hover:bg-surface hover:text-red-400"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* 2. Checklist de objetivos del día */}
        <section className="space-y-2.5 border-t border-line/50 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-muted uppercase">
              <ListChecks size={13} className="text-accent-strong" />
              Objetivos del día
            </h3>
            {totalTasks > 0 && (
              <span className="text-[11px] font-semibold text-accent-strong tabular-nums">
                {doneTasks}/{totalTasks}
              </span>
            )}
          </div>

          {totalTasks > 0 && (
            <div className="h-1.5 overflow-hidden rounded-full bg-line/60">
              <div
                className="h-full rounded-full bg-accent transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}

          {tasks.length > 0 && (
            <ul className="space-y-1">
              {tasks.map((t) => (
                <li
                  key={t.id}
                  draggable
                  onDragStart={(e) => setTaskDrag(e, iso, t.id)}
                  className="group flex items-center gap-1.5 rounded-xl bg-surface-strong/65 px-2 py-1.5 text-xs transition hover:bg-surface-strong"
                >
                  <GripVertical
                    size={12}
                    aria-hidden
                    className="shrink-0 cursor-grab text-muted/40 transition group-hover:text-muted"
                  />
                  <button
                    type="button"
                    onClick={() => onToggleTask(iso, t.id)}
                    aria-pressed={t.done}
                    aria-label={`${t.done ? 'Marcar pendiente' : 'Marcar completado'}: ${t.text}`}
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                      t.done
                        ? 'border-accent bg-accent text-bg'
                        : 'border-line hover:border-accent'
                    }`}
                  >
                    {t.done && <Check size={10} />}
                  </button>
                  <span
                    className={`min-w-0 flex-1 break-words ${
                      t.done ? 'text-muted line-through' : 'text-ink'
                    }`}
                  >
                    {t.text}
                  </span>
                  <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition group-hover:opacity-100 focus-within:opacity-100 sm:opacity-0">
                    {!t.done && (
                      <button
                        type="button"
                        onClick={() => onMoveTask(iso, t.id, postponeInfo.targetIso)}
                        title={postponeInfo.label}
                        aria-label={`${postponeInfo.label}: ${t.text}`}
                        className="rounded-md p-1 text-muted transition hover:bg-accent-soft hover:text-accent-strong"
                      >
                        <ArrowRight size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteTask(iso, t.id)}
                      title="Eliminar objetivo"
                      aria-label={`Eliminar objetivo: ${t.text}`}
                      className="rounded-md p-1 text-muted transition hover:text-red-400"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <QuickTaskInput
            iso={iso}
            placeholder="+ Añadir objetivo para este día…"
            ariaLabel={`Añadir objetivo para el ${formatFullDate(iso)}`}
            inputClassName="min-w-0 flex-1 rounded-xl border border-line/80 bg-surface-strong/80 px-3 py-1.5 text-xs text-ink outline-none focus:border-accent"
            showSubmitButton
            onAddTask={onAddTask}
          />
        </section>

        {/* 3. Notas y planificación del día */}
        <section className="space-y-2 border-t border-line/50 pt-4">
          <label
            htmlFor="inspector-day-note"
            className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-muted uppercase"
          >
            <CalendarIcon size={12} className="text-accent-strong" />
            Notas del día
          </label>
          <DayNoteTextarea
            iso={iso}
            value={text}
            autoGrow
            rows={3}
            onCommit={onCommitNote}
            placeholder="Plan de estudio, bloques horarios, temas a repasar, dudas…"
            ariaLabel={`Notas de agenda para el ${formatFullDate(iso)}`}
            className="w-full resize-none overflow-hidden rounded-xl border border-line/70 bg-bg/25 px-3 py-2.5 text-xs leading-relaxed text-ink outline-none transition hover:bg-bg/35 focus:border-accent focus:bg-surface-strong"
          />
          {unlinkedExam && (
            <button
              type="button"
              onClick={() => onPromoteExam(iso, unlinkedExam)}
              title="Crear examen vinculado en Recordatorios con este texto"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-accent-soft px-3 py-1.5 text-[11px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
            >
              <Sparkles size={12} /> Vincular «{unlinkedExam}» a Exámenes
            </button>
          )}
        </section>
      </div>
    </div>
  )
}

/** Panel lateral sticky en escritorio (lg+) junto al calendario mensual. */
export const DayInspectorSidebar = memo(function DayInspectorSidebar(
  props: DayInspectorProps
): React.JSX.Element {
  return (
    <aside
      aria-label="Detalle del día seleccionado"
      className="glass sticky top-0 hidden max-h-[calc(100vh-8.5rem)] w-[310px] shrink-0 flex-col overflow-hidden lg:flex xl:w-[365px]"
    >
      <DayInspectorBody {...props} />
    </aside>
  )
})

/** Cajón deslizable para pantallas estrechas (< lg) al pulsar un día en vista Mes. */
export const DayInspectorDrawer = memo(function DayInspectorDrawer({
  open,
  onClose,
  ...props
}: DayInspectorProps & {
  open: boolean
  onClose: () => void
}): React.JSX.Element {
  const drawerRef = useRef<HTMLElement>(null)
  useDialogA11y(open, onClose, drawerRef)

  return (
    <AnimatePresence>
      {open && (
        <div className="lg:hidden">
          <div className="fixed inset-0 z-40 bg-black/25" onClick={onClose} aria-hidden />
          <motion.aside
            ref={drawerRef}
            key="agenda-day-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Detalle del día seleccionado"
            tabIndex={-1}
            initial={{ opacity: 0, x: 28 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 28 }}
            transition={{ duration: 0.18 }}
            className="glass fixed inset-x-2 top-[calc(4rem+env(safe-area-inset-top,0px))] bottom-[calc(0.5rem+env(safe-area-inset-bottom,0px))] z-50 flex flex-col overflow-hidden bg-surface-strong shadow-2xl outline-none sm:inset-auto sm:top-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:right-[calc(0.75rem+env(safe-area-inset-right,0px))] sm:bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:w-[23rem] sm:max-w-[calc(100vw-1.5rem)]"
          >
            <DayInspectorBody {...props} onCloseDrawer={onClose} />
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
})
