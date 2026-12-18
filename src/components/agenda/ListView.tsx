import { memo, useMemo, useRef, useState, useEffect } from 'react'
import {
  ArrowRight,
  Check,
  Clock,
  Expand,
  FileText,
  GraduationCap,
  Plus,
  Sparkles,
  X
} from 'lucide-react'
import type { AgendaData, AgendaTask, Reminder } from '../../shared/types'
import type { FullSubject } from '../../lib/subjects'
import { formatFullDate, formatMinutes } from '../../lib/dates'
import { isExamReminder } from '../../lib/exams'
import {
  EMPTY_REMINDERS,
  EMPTY_TASKS,
  MONTH_NAMES,
  WEEKDAY_SHORT,
  detectUnlinkedExamLine,
  postponeTargetIso,
  setReminderDrag,
  setTaskDrag,
  type DayCell
} from './agendaUtils'
import DayNoteTextarea from './DayNoteTextarea'
import QuickTaskInput from './QuickTaskInput'

const ListDayRow = memo(function ListDayRow({
  cell,
  todayIso,
  dayRems,
  text,
  tasks,
  studied,
  selected,
  isDragTarget,
  subjectById,
  rowRef,
  onSelectDay,
  onOpenQuickExam,
  onOpenWeek,
  onOpenDetail,
  onDragOverDay,
  onDragLeaveDay,
  onDropDay,
  onToggleReminder,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onMoveTask,
  onCommitNote,
  onPromoteExam
}: {
  cell: DayCell
  todayIso: string
  dayRems: Reminder[]
  text: string
  tasks: AgendaTask[]
  studied: number
  selected: boolean
  isDragTarget: boolean
  subjectById: Map<string, FullSubject>
  rowRef?: React.RefObject<HTMLDivElement | null>
  onSelectDay: (iso: string) => void
  onOpenQuickExam: (iso: string) => void
  onOpenWeek: (iso: string) => void
  onOpenDetail: (iso: string) => void
  onDragOverDay: (iso: string) => void
  onDragLeaveDay: (iso: string) => void
  onDropDay: (e: React.DragEvent, iso: string) => void
  onToggleReminder: (id: string, done: boolean) => void
  onAddTask: (iso: string, text: string) => void
  onToggleTask: (iso: string, taskId: string) => void
  onDeleteTask: (iso: string, taskId: string) => void
  onMoveTask: (fromIso: string, taskId: string, toIso: string) => void
  onCommitNote: (iso: string, text: string) => void
  onPromoteExam: (iso: string, title: string) => void
}): React.JSX.Element {
  const [noteOpen, setNoteOpen] = useState(false)
  const hasNote = text.trim().length > 0
  const showNoteBox = hasNote || noteOpen || cell.isToday
  const unlinkedExam = useMemo(() => detectUnlinkedExamLine(text, dayRems), [text, dayRems])
  const postponeInfo = useMemo(() => postponeTargetIso(cell.iso, todayIso), [cell.iso, todayIso])
  const fullDate = formatFullDate(cell.iso)

  return (
    <div
      ref={rowRef}
      onClick={() => onSelectDay(cell.iso)}
      onDragOver={(e) => {
        e.preventDefault()
        onDragOverDay(cell.iso)
      }}
      onDragLeave={() => onDragLeaveDay(cell.iso)}
      onDrop={(e) => onDropDay(e, cell.iso)}
      className={`cv-row flex flex-col gap-3 rounded-xl border p-3 transition sm:flex-row sm:items-start ${
        isDragTarget
          ? 'border-accent bg-accent-soft/35 ring-2 ring-accent'
          : cell.isToday
            ? 'border-accent bg-accent-soft/25 ring-1 ring-accent/55'
            : selected
              ? 'border-accent/75 bg-surface-strong/85'
              : 'border-line/70 bg-surface-strong/55 hover:border-accent/45'
      }`}
    >
      {/* Columna de fecha y acciones compactas */}
      <div className="flex shrink-0 items-center justify-between gap-2 sm:w-36 sm:flex-col sm:items-start">
        <div className="flex items-center gap-2">
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-xl text-sm font-bold ${
              cell.isToday
                ? 'bg-accent text-bg shadow-xs'
                : cell.isWeekend
                  ? 'bg-accent-soft/60 text-accent-strong'
                  : 'bg-surface text-ink'
            }`}
          >
            {cell.day}
          </span>
          <div>
            <p className="text-xs font-semibold text-ink">{WEEKDAY_SHORT[cell.weekdayIdx]}</p>
            {cell.isToday && (
              <span className="rounded-full bg-accent px-1.5 py-0.2 text-[9px] font-bold text-bg uppercase">
                Hoy
              </span>
            )}
          </div>
        </div>

        {studied > 0 && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-strong">
            <Clock size={11} /> {formatMinutes(studied)}
          </span>
        )}

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onSelectDay(cell.iso)
              onOpenQuickExam(cell.iso)
            }}
            title="Añadir examen o recordatorio"
            className="flex items-center gap-1 rounded-lg bg-accent-soft px-2 py-1 text-[11px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
          >
            <Plus size={11} /> Evento
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpenWeek(cell.iso)
            }}
            title="Ver esta semana"
            className="rounded-lg bg-surface px-1.5 py-1 text-[10px] font-medium text-muted hover:text-ink"
          >
            Semana
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onSelectDay(cell.iso)
              onOpenDetail(cell.iso)
            }}
            title="Ampliar día"
            aria-label={`Abrir detalle del ${fullDate}`}
            className="rounded-lg bg-surface p-1 text-muted hover:text-ink"
          >
            <Expand size={12} />
          </button>
        </div>
      </div>

      {/* Contenido: exámenes + objetivos + nota */}
      <div className="min-w-0 flex-1 space-y-2.5">
        {dayRems.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {dayRems.map((r) => {
              const exam = isExamReminder(r)
              const sub = r.subjectId ? subjectById.get(r.subjectId) : undefined
              return (
                <div
                  key={r.id}
                  draggable
                  onDragStart={(e) => {
                    e.stopPropagation()
                    setReminderDrag(e, r.id)
                  }}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelectDay(cell.iso)
                    onOpenDetail(cell.iso)
                  }}
                  className={`flex cursor-pointer flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                    exam
                      ? 'border-accent/60 bg-accent-soft font-semibold text-ink'
                      : 'border-line bg-surface text-ink'
                  } ${r.done ? 'opacity-55 line-through' : ''}`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onToggleReminder(r.id, !r.done)
                    }}
                    aria-label={`${r.done ? 'Marcar pendiente' : 'Marcar completado'}: ${r.title}`}
                    aria-pressed={r.done}
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      r.done ? 'border-accent bg-accent text-bg' : 'border-muted'
                    }`}
                  >
                    {r.done && <Check size={10} />}
                  </button>
                  {exam && <GraduationCap size={13} className="shrink-0 text-accent-strong" />}
                  <span className="min-w-0 break-words">
                    {r.time ? `${r.time} · ` : ''}
                    {r.title}
                  </span>
                  {sub && (
                    <span
                      className="max-w-40 truncate rounded-full px-1.5 py-0.2 text-[10px] font-semibold text-gray-900"
                      style={{ backgroundColor: sub.color }}
                    >
                      {sub.name}
                    </span>
                  )}
                  {r.grade !== null && r.grade !== undefined && (
                    <span className="rounded bg-accent px-1.5 py-0.2 text-[10px] font-bold text-bg">
                      Nota: {r.grade}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* Objetivos del día */}
        {tasks.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tasks.map((t) => (
              <div
                key={t.id}
                draggable
                onDragStart={(e) => {
                  e.stopPropagation()
                  setTaskDrag(e, cell.iso, t.id)
                }}
                className="group/task inline-flex items-center gap-1.5 rounded-lg border border-line/70 bg-surface px-2.5 py-1 text-xs"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onToggleTask(cell.iso, t.id)
                  }}
                  aria-pressed={t.done}
                  className={`flex items-center gap-1.5 text-left ${
                    t.done ? 'text-muted line-through' : 'text-ink'
                  }`}
                >
                  <span
                    className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                      t.done ? 'border-accent bg-accent text-bg' : 'border-line'
                    }`}
                  >
                    {t.done && <Check size={9} />}
                  </span>
                  <span>{t.text}</span>
                </button>
                {!t.done && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onMoveTask(cell.iso, t.id, postponeInfo.targetIso)
                    }}
                    title={postponeInfo.label}
                    aria-label={`${postponeInfo.label}: ${t.text}`}
                    className="text-muted opacity-55 transition hover:text-accent-strong group-hover/task:opacity-100 focus-visible:opacity-100"
                  >
                    <ArrowRight size={11} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onDeleteTask(cell.iso, t.id)
                  }}
                  title="Eliminar objetivo"
                  aria-label={`Eliminar objetivo: ${t.text}`}
                  className="text-muted opacity-55 transition hover:text-red-400 group-hover/task:opacity-100 focus-visible:opacity-100"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Nota del día (autoajustable) */}
        {showNoteBox && (
          <div onClick={(e) => e.stopPropagation()}>
            <DayNoteTextarea
              iso={cell.iso}
              value={text}
              autoGrow
              autoFocus={noteOpen && !hasNote}
              rows={2}
              onFocusDay={onSelectDay}
              onCommit={(d, val) => {
                onCommitNote(d, val)
                if (!val.trim()) setNoteOpen(false)
              }}
              placeholder="Planificación o notas del día…"
              ariaLabel={`Notas de agenda para el ${fullDate}`}
              className="w-full resize-none overflow-hidden rounded-xl border border-line/60 bg-bg/25 px-3 py-2 text-xs leading-relaxed text-ink outline-none focus:border-accent focus:bg-surface-strong"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-44 flex-1">
            <QuickTaskInput
              iso={cell.iso}
              placeholder="+ Añadir objetivo (Intro)…"
              ariaLabel={`Añadir objetivo el ${fullDate}`}
              inputClassName="min-w-0 flex-1 rounded-lg border border-line/60 bg-bg/20 px-2.5 py-1 text-xs text-ink outline-none focus:border-accent focus:bg-surface-strong"
              showSubmitButton
              onFocusDay={onSelectDay}
              onAddTask={onAddTask}
            />
          </div>
          {!showNoteBox && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onSelectDay(cell.iso)
                setNoteOpen(true)
              }}
              className="flex items-center gap-1 rounded-lg border border-line/60 bg-surface px-2 py-1 text-[11px] font-medium text-muted transition hover:border-accent hover:text-accent-strong"
            >
              <FileText size={11} /> + Nota
            </button>
          )}
        </div>

        {unlinkedExam && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onPromoteExam(cell.iso, unlinkedExam)
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
          >
            <Sparkles size={11} /> Vincular «{unlinkedExam}» a Exámenes
          </button>
        )}
      </div>
    </div>
  )
})

interface ListViewProps {
  year: number
  month: number
  todayIso: string
  onlyMonthCells: DayCell[]
  agenda: AgendaData
  remindersByDate: Map<string, Reminder[]>
  minutesByDate: Map<string, number>
  subjectById: Map<string, FullSubject>
  selectedIso: string
  dragOverIso: string | null
  matchesSearch: (iso: string) => boolean
  onSelectDay: (iso: string) => void
  onOpenQuickExam: (iso: string) => void
  onOpenWeek: (iso: string) => void
  onOpenDetail: (iso: string) => void
  onDragOverDay: (iso: string) => void
  onDragLeaveDay: (iso: string) => void
  onDropDay: (e: React.DragEvent, iso: string) => void
  onToggleReminder: (id: string, done: boolean) => void
  onAddTask: (iso: string, text: string) => void
  onToggleTask: (iso: string, taskId: string) => void
  onDeleteTask: (iso: string, taskId: string) => void
  onMoveTask: (fromIso: string, taskId: string, toIso: string) => void
  onCommitNote: (iso: string, text: string) => void
  onPromoteExam: (iso: string, title: string) => void
}

const ListView = memo(function ListView({
  year,
  month,
  todayIso,
  onlyMonthCells,
  agenda,
  remindersByDate,
  minutesByDate,
  subjectById,
  selectedIso,
  dragOverIso,
  matchesSearch,
  onSelectDay,
  onOpenQuickExam,
  onOpenWeek,
  onOpenDetail,
  onDragOverDay,
  onDragLeaveDay,
  onDropDay,
  onToggleReminder,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onMoveTask,
  onCommitNote,
  onPromoteExam
}: ListViewProps): React.JSX.Element {
  // Por defecto: cuaderno compacto con días activos + Hoy (evita 25 filas vacías)
  const [onlyActive, setOnlyActive] = useState(true)
  const todayListRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      todayListRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
    return () => cancelAnimationFrame(id)
  }, [year, month])

  const filteredCells = useMemo(() => {
    return onlyMonthCells.filter((cell) => {
      if (!matchesSearch(cell.iso)) return false
      if (!onlyActive) return true
      const hasRem = (remindersByDate.get(cell.iso)?.length ?? 0) > 0
      const entry = agenda[cell.iso]
      const hasNotes = Boolean(entry?.text?.trim()) || (entry?.tasks?.length ?? 0) > 0
      const hasStudy = (minutesByDate.get(cell.iso) ?? 0) > 0
      return hasRem || hasNotes || hasStudy || cell.isToday
    })
  }, [onlyMonthCells, matchesSearch, onlyActive, remindersByDate, agenda, minutesByDate])

  return (
    <section className="glass space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-ink">
            {MONTH_NAMES[month]} {year}
          </h2>
          <p className="text-[11px] text-muted">
            {filteredCells.length}{' '}
            {filteredCells.length === 1 ? 'día mostrado' : 'días mostrados'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Filtrar días en vista lista"
          className="flex rounded-xl border border-line/80 bg-surface-strong/80 p-0.5 text-xs"
        >
          <button
            type="button"
            aria-pressed={onlyActive}
            onClick={() => setOnlyActive(true)}
            className={`rounded-lg px-2.5 py-1 font-medium transition ${
              onlyActive ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
            }`}
          >
            Con actividad y hoy
          </button>
          <button
            type="button"
            aria-pressed={!onlyActive}
            onClick={() => setOnlyActive(false)}
            className={`rounded-lg px-2.5 py-1 font-medium transition ${
              !onlyActive ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
            }`}
          >
            Todos los días
          </button>
        </div>
      </div>

      {filteredCells.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-8 text-center text-xs text-muted">
          <p>No hay días con actividad en {MONTH_NAMES[month]} que coincidan con el filtro.</p>
          {onlyActive && (
            <button
              type="button"
              onClick={() => setOnlyActive(false)}
              className="mt-2 font-semibold text-accent-strong hover:underline"
            >
              Mostrar todos los días del mes
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredCells.map((cell) => {
            const entry = agenda[cell.iso]
            return (
              <ListDayRow
                key={cell.iso}
                cell={cell}
                todayIso={todayIso}
                dayRems={remindersByDate.get(cell.iso) ?? EMPTY_REMINDERS}
                text={entry?.text ?? ''}
                tasks={entry?.tasks ?? EMPTY_TASKS}
                studied={minutesByDate.get(cell.iso) ?? 0}
                selected={selectedIso === cell.iso}
                isDragTarget={dragOverIso === cell.iso}
                subjectById={subjectById}
                rowRef={cell.isToday ? todayListRef : undefined}
                onSelectDay={onSelectDay}
                onOpenQuickExam={onOpenQuickExam}
                onOpenWeek={onOpenWeek}
                onOpenDetail={onOpenDetail}
                onDragOverDay={onDragOverDay}
                onDragLeaveDay={onDragLeaveDay}
                onDropDay={onDropDay}
                onToggleReminder={onToggleReminder}
                onAddTask={onAddTask}
                onToggleTask={onToggleTask}
                onDeleteTask={onDeleteTask}
                onMoveTask={onMoveTask}
                onCommitNote={onCommitNote}
                onPromoteExam={onPromoteExam}
              />
            )
          })}
        </div>
      )}
    </section>
  )
})

export default ListView
