import { memo } from 'react'
import { Check, Clock, FileText, GraduationCap, Plus } from 'lucide-react'
import type { AgendaData, AgendaTask, Reminder } from '../../shared/types'
import type { FullSubject } from '../../lib/subjects'
import { formatMinutes } from '../../lib/dates'
import { isExamReminder } from '../../lib/exams'
import {
  EMPTY_REMINDERS,
  EMPTY_TASKS,
  WEEKDAY_SHORT,
  setReminderDrag,
  type DayCell
} from './agendaUtils'

const MAX_PILLS = 3

const MonthDayCell = memo(function MonthDayCell({
  cell,
  dayRems,
  text,
  tasks,
  studied,
  visibleBySearch,
  selected,
  isDragTarget,
  subjectById,
  onSelectDay,
  onOpenDetail,
  onOpenQuickExam,
  onDragOverDay,
  onDragLeaveDay,
  onDropDay
}: {
  cell: DayCell
  dayRems: Reminder[]
  text: string
  tasks: AgendaTask[]
  studied: number
  visibleBySearch: boolean
  selected: boolean
  isDragTarget: boolean
  subjectById: Map<string, FullSubject>
  onSelectDay: (iso: string) => void
  onOpenDetail: (iso: string) => void
  onOpenQuickExam: (iso: string) => void
  onDragOverDay: (iso: string) => void
  onDragLeaveDay: (iso: string) => void
  onDropDay: (e: React.DragEvent, iso: string) => void
}): React.JSX.Element {
  const hasNote = text.trim().length > 0
  const totalTasks = tasks.length
  const doneTasks = totalTasks > 0 ? tasks.reduce((acc, t) => acc + (t.done ? 1 : 0), 0) : 0
  const allTasksDone = totalTasks > 0 && doneTasks === totalTasks
  const hasFooter = totalTasks > 0 || hasNote || studied > 0

  const visibleRems = dayRems.slice(0, MAX_PILLS)
  const overflowCount = dayRems.length - visibleRems.length

  return (
    <div
      role="button"
      tabIndex={cell.inMonth ? 0 : -1}
      aria-pressed={selected}
      aria-label={`${WEEKDAY_SHORT[cell.weekdayIdx]} ${cell.day}${cell.isToday ? ', hoy' : ''}${
        dayRems.length ? `, ${dayRems.length} eventos` : ''
      }${totalTasks ? `, ${doneTasks} de ${totalTasks} objetivos` : ''}`}
      onClick={() => onSelectDay(cell.iso)}
      onDoubleClick={() => onOpenDetail(cell.iso)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelectDay(cell.iso)
        }
      }}
      onDragOver={(e) => {
        e.preventDefault()
        onDragOverDay(cell.iso)
      }}
      onDragLeave={() => onDragLeaveDay(cell.iso)}
      onDrop={(e) => onDropDay(e, cell.iso)}
      className={`${
        !cell.inMonth ? 'hidden md:flex md:opacity-40 hover:md:opacity-75' : 'flex'
      } group relative min-h-[104px] min-w-0 cursor-pointer flex-col justify-between gap-1.5 overflow-hidden rounded-xl border p-2 text-left transition outline-none focus-visible:ring-2 focus-visible:ring-accent sm:min-h-[116px] ${
        isDragTarget
          ? 'border-accent bg-accent-soft/45 ring-2 ring-accent'
          : selected
            ? 'border-accent bg-surface-strong/95 shadow-sm ring-1 ring-accent/60'
            : cell.isToday
              ? 'border-accent/65 bg-accent-soft/25'
              : cell.isWeekend
                ? 'border-line/55 bg-surface-strong/35 hover:border-accent/45 hover:bg-surface-strong/65'
                : 'border-line/70 bg-surface-strong/60 hover:border-accent/45 hover:bg-surface-strong/85'
      } ${!visibleBySearch ? 'opacity-25' : ''}`}
    >
      {/* Cabecera: número del día + botón rápido + en hover */}
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5">
          <span
            className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-bold ${
              cell.isToday
                ? 'bg-accent text-bg shadow-xs'
                : selected
                  ? 'text-accent-strong'
                  : cell.isWeekend
                    ? 'text-accent-strong/85'
                    : 'text-ink'
            }`}
          >
            {cell.day}
          </span>
          <span className="text-[11px] font-medium text-muted md:hidden">
            {WEEKDAY_SHORT[cell.weekdayIdx]}
          </span>
          {cell.isToday && (
            <span className="rounded-full bg-accent-soft px-1.5 py-0.2 text-[9px] font-bold tracking-wide text-accent-strong uppercase">
              Hoy
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onOpenQuickExam(cell.iso)
          }}
          title="Añadir examen o recordatorio este día"
          aria-label={`Añadir evento el día ${cell.day}`}
          className="rounded-md p-0.5 text-muted opacity-0 transition group-hover:opacity-100 hover:bg-accent-soft hover:text-accent-strong focus-visible:opacity-100"
        >
          <Plus size={13} />
        </button>
      </div>

      {/* Píldoras compactas de exámenes y recordatorios (máx. 3 + contador) */}
      <div className="min-h-0 flex-1 space-y-1">
        {visibleRems.map((r) => {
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
              title={`${exam ? 'Examen' : 'Recordatorio'}: ${r.title}${
                sub ? ` (${sub.name})` : ''
              }${r.time ? ` · ${r.time}` : ''} — Arrastra para mover de día`}
              style={
                exam
                  ? { borderLeftColor: sub?.color ?? 'var(--accent-strong)' }
                  : undefined
              }
              className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] leading-tight transition ${
                exam
                  ? 'border-l-2 bg-accent-soft/85 font-semibold text-ink'
                  : 'bg-surface/85 text-ink'
              } ${r.done ? 'opacity-50 line-through' : ''}`}
            >
              {exam ? (
                <GraduationCap size={10} className="shrink-0 text-accent-strong" />
              ) : (
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: sub?.color ?? 'var(--accent)' }}
                />
              )}
              <span className="min-w-0 flex-1 truncate">{r.title}</span>
            </div>
          )
        })}
        {overflowCount > 0 && (
          <p className="px-1 text-[10px] font-semibold text-accent-strong">+{overflowCount} más</p>
        )}
      </div>

      {/* Pie discreto: progreso de objetivos, indicador de nota y tiempo estudiado */}
      {hasFooter && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px] text-muted">
          {totalTasks > 0 && (
            <span
              title={`${doneTasks} de ${totalTasks} objetivos completados`}
              className={`inline-flex items-center gap-0.5 rounded-md px-1 py-0.2 font-semibold tabular-nums ${
                allTasksDone
                  ? 'bg-accent text-bg'
                  : 'bg-surface/90 text-ink/85'
              }`}
            >
              <Check size={9} strokeWidth={3} />
              {doneTasks}/{totalTasks}
            </span>
          )}
          {hasNote && (
            <span
              title={text.trim().slice(0, 120)}
              aria-label="Tiene nota planificada"
              className="inline-flex items-center text-accent-strong/80"
            >
              <FileText size={10} />
            </span>
          )}
          {studied > 0 && (
            <span
              title={`Estudiado: ${formatMinutes(studied)}`}
              className="ml-auto inline-flex items-center gap-0.5 truncate text-[10px] font-medium text-accent-strong"
            >
              <Clock size={9} />
              {formatMinutes(studied)}
            </span>
          )}
        </div>
      )}
    </div>
  )
})

interface MonthViewProps {
  monthGrid: DayCell[]
  agenda: AgendaData
  remindersByDate: Map<string, Reminder[]>
  minutesByDate: Map<string, number>
  subjectById: Map<string, FullSubject>
  selectedIso: string
  dragOverIso: string | null
  matchesSearch: (iso: string) => boolean
  onSelectDay: (iso: string) => void
  onOpenDetail: (iso: string) => void
  onOpenQuickExam: (iso: string) => void
  onDragOverDay: (iso: string) => void
  onDragLeaveDay: (iso: string) => void
  onDropDay: (e: React.DragEvent, iso: string) => void
}

const MonthView = memo(function MonthView({
  monthGrid,
  agenda,
  remindersByDate,
  minutesByDate,
  subjectById,
  selectedIso,
  dragOverIso,
  matchesSearch,
  onSelectDay,
  onOpenDetail,
  onOpenQuickExam,
  onDragOverDay,
  onDragLeaveDay,
  onDropDay
}: MonthViewProps): React.JSX.Element {
  return (
    <section className="glass min-w-0 flex-1 overflow-hidden p-3 sm:p-4">
      <div className="mb-2 hidden grid-cols-7 gap-1.5 md:grid lg:gap-2">
        {WEEKDAY_SHORT.map((w, idx) => (
          <div
            key={w}
            className={`px-1 py-1 text-center text-[11px] font-semibold tracking-wider uppercase ${
              idx >= 5 ? 'text-accent-strong/80' : 'text-muted'
            }`}
          >
            {w}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 md:grid-cols-7 lg:gap-2">
        {monthGrid.map((cell) => {
          const entry = agenda[cell.iso]
          return (
            <MonthDayCell
              key={cell.iso}
              cell={cell}
              dayRems={remindersByDate.get(cell.iso) ?? EMPTY_REMINDERS}
              text={entry?.text ?? ''}
              tasks={entry?.tasks ?? EMPTY_TASKS}
              studied={minutesByDate.get(cell.iso) ?? 0}
              visibleBySearch={matchesSearch(cell.iso)}
              selected={selectedIso === cell.iso}
              isDragTarget={dragOverIso === cell.iso}
              subjectById={subjectById}
              onSelectDay={onSelectDay}
              onOpenDetail={onOpenDetail}
              onOpenQuickExam={onOpenQuickExam}
              onDragOverDay={onDragOverDay}
              onDragLeaveDay={onDragLeaveDay}
              onDropDay={onDropDay}
            />
          )
        })}
      </div>
    </section>
  )
})

export default MonthView
