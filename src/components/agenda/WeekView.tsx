import { memo, useMemo, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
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

const WeekDayColumn = memo(function WeekDayColumn({
  cell,
  todayIso,
  dayRems,
  text,
  tasks,
  studied,
  visibleBySearch,
  selected,
  isDragTarget,
  subjectById,
  onSelectDay,
  onOpenQuickExam,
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
  visibleBySearch: boolean
  selected: boolean
  isDragTarget: boolean
  subjectById: Map<string, FullSubject>
  onSelectDay: (iso: string) => void
  onOpenQuickExam: (iso: string) => void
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
  const showNoteBox = hasNote || noteOpen
  const unlinkedExam = useMemo(() => detectUnlinkedExamLine(text, dayRems), [text, dayRems])
  const postponeInfo = useMemo(() => postponeTargetIso(cell.iso, todayIso), [cell.iso, todayIso])
  const fullDate = formatFullDate(cell.iso)

  return (
    <div
      onClick={() => onSelectDay(cell.iso)}
      onDragOver={(e) => {
        e.preventDefault()
        onDragOverDay(cell.iso)
      }}
      onDragLeave={() => onDragLeaveDay(cell.iso)}
      onDrop={(e) => onDropDay(e, cell.iso)}
      className={`glass group flex min-h-60 min-w-0 flex-col justify-between gap-2.5 overflow-hidden p-3 transition xl:min-h-[26rem] xl:p-2.5 ${
        isDragTarget
          ? 'border-accent bg-accent-soft/40 ring-2 ring-accent'
          : cell.isToday
            ? 'border-accent bg-accent-soft/25 ring-1 ring-accent/60'
            : selected
              ? 'border-accent/70 bg-surface-strong/85'
              : 'hover:border-accent/45'
      } ${!visibleBySearch ? 'opacity-30' : ''}`}
    >
      <div className="space-y-2.5">
        {/* Cabecera del día */}
        <div className="flex items-start justify-between gap-1 border-b border-line/50 pb-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold tracking-wide text-muted uppercase">
                {WEEKDAY_SHORT[cell.weekdayIdx]}
              </span>
              {cell.isToday && (
                <span className="rounded-full bg-accent px-1.5 py-0.2 text-[9px] font-bold tracking-wide text-bg uppercase">
                  Hoy
                </span>
              )}
            </div>
            <p className="mt-0.5 flex items-baseline gap-1 text-base font-bold">
              <span className={cell.isToday ? 'text-accent-strong' : 'text-ink'}>{cell.day}</span>
              <span className="text-[11px] font-normal text-muted">
                {MONTH_NAMES[cell.month].slice(0, 3)}
              </span>
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onSelectDay(cell.iso)
                onOpenQuickExam(cell.iso)
              }}
              title="Añadir examen o recordatorio"
              aria-label={`Añadir evento el ${fullDate}`}
              className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-accent-strong"
            >
              <Plus size={13} />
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
              className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink"
            >
              <Expand size={12} />
            </button>
          </div>
        </div>

        {studied > 0 && (
          <p className="inline-flex items-center gap-1 rounded-lg bg-accent-soft/55 px-2 py-0.5 text-[11px] font-medium text-accent-strong">
            <Clock size={11} /> {formatMinutes(studied)}
          </p>
        )}

        {/* Exámenes y recordatorios */}
        {dayRems.length > 0 && (
          <div className="space-y-1.5">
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
                  style={
                    exam
                      ? { borderLeftColor: sub?.color ?? 'var(--accent-strong)' }
                      : undefined
                  }
                  title={`${exam ? 'Examen' : 'Recordatorio'}: ${r.title}${
                    sub ? ` (${sub.name})` : ''
                  } — Arrastra para mover de día`}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-lg p-1.5 text-xs transition ${
                    exam
                      ? 'border border-accent/40 border-l-3 bg-accent-soft/80 font-semibold'
                      : 'bg-surface-strong/80 hover:bg-accent-soft/45'
                  } ${r.done ? 'opacity-50 line-through' : ''}`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onToggleReminder(r.id, !r.done)
                    }}
                    aria-label={`${r.done ? 'Marcar pendiente' : 'Marcar completado'}: ${r.title}`}
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      r.done ? 'border-accent bg-accent text-bg' : 'border-muted'
                    }`}
                  >
                    {r.done && <Check size={9} />}
                  </button>
                  {exam ? (
                    <GraduationCap size={12} className="shrink-0 text-accent-strong" />
                  ) : (
                    sub && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: sub.color }}
                      />
                    )
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    {r.time ? `${r.time} · ` : ''}
                    {r.title}
                  </span>
                  {r.grade !== null && r.grade !== undefined && (
                    <span className="shrink-0 rounded bg-accent px-1 text-[9px] font-bold text-bg">
                      {r.grade}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* Checklist de objetivos (arrastrables y posponibles) */}
        {tasks.length > 0 && (
          <div className="space-y-1">
            {tasks.map((t) => (
              <div
                key={t.id}
                draggable
                onDragStart={(e) => {
                  e.stopPropagation()
                  setTaskDrag(e, cell.iso, t.id)
                }}
                className="group/task flex items-center justify-between gap-1 rounded-lg px-1 py-0.5 text-xs hover:bg-surface-strong/60"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onToggleTask(cell.iso, t.id)
                  }}
                  aria-pressed={t.done}
                  className={`flex min-w-0 flex-1 items-center gap-1.5 text-left ${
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
                  <span className="truncate">{t.text}</span>
                </button>
                <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition group-hover/task:opacity-100 focus-within:opacity-100 sm:opacity-0">
                  {!t.done && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onMoveTask(cell.iso, t.id, postponeInfo.targetIso)
                      }}
                      title={postponeInfo.label}
                      aria-label={`${postponeInfo.label}: ${t.text}`}
                      className="rounded p-0.5 text-muted hover:text-accent-strong"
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
                    className="rounded p-0.5 text-muted hover:text-red-400"
                  >
                    <X size={11} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Nota bajo demanda (no ocupa espacio si el día está vacío hasta pulsar «+ Nota») */}
        {showNoteBox && (
          <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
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
              placeholder="Nota o plan del día…"
              ariaLabel={`Notas de agenda para el ${fullDate}`}
              className="w-full resize-none overflow-hidden rounded-xl border border-line/60 bg-bg/25 p-2 text-xs leading-relaxed text-ink outline-none focus:border-accent focus:bg-surface-strong"
            />
            {unlinkedExam && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onPromoteExam(cell.iso, unlinkedExam)
                }}
                className="flex w-full items-center justify-center gap-1 rounded-lg bg-accent-soft px-2 py-1 text-[10px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
              >
                <Sparkles size={10} /> Vincular «{unlinkedExam}»
              </button>
            )}
          </div>
        )}
      </div>

      {/* Pie ligero: añadir objetivo + botón discreto "+ Nota" si aún no tiene nota */}
      <div className="space-y-1.5 border-t border-line/40 pt-2">
        <QuickTaskInput
          iso={cell.iso}
          placeholder="+ Añadir objetivo…"
          ariaLabel={`Añadir objetivo el ${fullDate}`}
          inputClassName="min-w-0 flex-1 rounded-lg border border-transparent bg-bg/20 px-2 py-1 text-[11px] text-ink outline-none transition hover:bg-bg/35 focus:border-accent focus:bg-surface-strong"
          onFocusDay={onSelectDay}
          onAddTask={onAddTask}
        />
        {!showNoteBox && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onSelectDay(cell.iso)
              setNoteOpen(true)
            }}
            className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted opacity-70 transition hover:bg-accent-soft/60 hover:text-accent-strong hover:opacity-100"
          >
            <FileText size={11} /> + Nota
          </button>
        )}
      </div>
    </div>
  )
})

interface WeekViewProps {
  todayIso: string
  weekCells: DayCell[]
  monthWeeks: DayCell[][]
  activeWeekIdx: number
  weekRangeLabel: string
  agenda: AgendaData
  remindersByDate: Map<string, Reminder[]>
  minutesByDate: Map<string, number>
  subjectById: Map<string, FullSubject>
  selectedIso: string
  dragOverIso: string | null
  matchesSearch: (iso: string) => boolean
  onStepWeek: (delta: number) => void
  onSelectDay: (iso: string) => void
  onOpenQuickExam: (iso: string) => void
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

const WeekView = memo(function WeekView({
  todayIso,
  weekCells,
  monthWeeks,
  activeWeekIdx,
  weekRangeLabel,
  agenda,
  remindersByDate,
  minutesByDate,
  subjectById,
  selectedIso,
  dragOverIso,
  matchesSearch,
  onStepWeek,
  onSelectDay,
  onOpenQuickExam,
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
}: WeekViewProps): React.JSX.Element {
  return (
    <div className="space-y-3">
      {/* Barra dedicada de navegación entre semanas */}
      <div className="glass flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onStepWeek(-1)}
            className="flex items-center gap-1 rounded-xl border border-line/80 bg-surface-strong/85 px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-accent hover:text-accent-strong"
          >
            <ChevronLeft size={14} />
            <span className="hidden sm:inline">Anterior</span>
          </button>
          <span className="px-2 text-xs font-bold text-ink sm:text-sm">
            Semana {activeWeekIdx + 1} · <span className="font-medium text-muted">{weekRangeLabel}</span>
          </span>
          <button
            type="button"
            onClick={() => onStepWeek(1)}
            className="flex items-center gap-1 rounded-xl border border-line/80 bg-surface-strong/85 px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-accent hover:text-accent-strong"
          >
            <span className="hidden sm:inline">Siguiente</span>
            <ChevronRight size={14} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {monthWeeks.map((w, idx) => {
            const first = w[0]
            const last = w[6]
            const isActive = idx === activeWeekIdx
            const label = `${first.day} ${MONTH_NAMES[first.month].slice(0, 3)}–${last.day} ${MONTH_NAMES[last.month].slice(0, 3)}`
            return (
              <button
                key={first.iso}
                type="button"
                onClick={() => {
                  const inMonthDay = w.find((c) => c.inMonth) ?? w[0]
                  onSelectDay(inMonthDay.iso)
                }}
                aria-pressed={isActive}
                title={`Semana ${idx + 1} (${label})`}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  isActive
                    ? 'bg-accent text-bg shadow-2xs'
                    : 'border border-line/70 bg-surface-strong/75 text-muted hover:border-accent hover:text-ink'
                }`}
              >
                Sem {idx + 1}
              </button>
            )
          })}
        </div>
      </div>

      {/* Rejilla respiratoria: 2 columnas cómodas en pantallas medianas, 7 en xl+ */}
      <section className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-7 xl:gap-2">
        {weekCells.map((cell) => {
          const entry = agenda[cell.iso]
          return (
            <WeekDayColumn
              key={cell.iso}
              cell={cell}
              todayIso={todayIso}
              dayRems={remindersByDate.get(cell.iso) ?? EMPTY_REMINDERS}
              text={entry?.text ?? ''}
              tasks={entry?.tasks ?? EMPTY_TASKS}
              studied={minutesByDate.get(cell.iso) ?? 0}
              visibleBySearch={matchesSearch(cell.iso)}
              selected={selectedIso === cell.iso}
              isDragTarget={dragOverIso === cell.iso}
              subjectById={subjectById}
              onSelectDay={onSelectDay}
              onOpenQuickExam={onOpenQuickExam}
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
      </section>
    </div>
  )
})

export default WeekView
