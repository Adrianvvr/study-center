import { useState } from 'react'
import { motion } from 'framer-motion'
import { AlarmClockPlus, Check, GraduationCap, Pencil, Trash2 } from 'lucide-react'
import type { Reminder } from '../../shared/types'
import { useData } from '../../context/DataContext'
import { addDays, daysLeft, formatFullDate, localDateStr } from '../../lib/dates'
import { isExamReminder, urgencyOf } from '../../lib/exams'
import { fmtScore } from '../../lib/subjects'
import ReminderForm from './ReminderForm'

/** Fila de recordatorio: marcar hecho, posponer, editar y borrar. */
export default function ReminderItem({
  r,
  showSubject = true
}: {
  r: Reminder
  showSubject?: boolean
}): React.JSX.Element {
  const { subjects, updateReminder, deleteReminder } = useData()
  const [editing, setEditing] = useState(false)
  const subject = subjects.find((s) => s.id === r.subjectId)

  if (editing) {
    return (
      <li className="rounded-lg bg-accent-soft/50 p-2">
        <ReminderForm
          editing
          lockSubject={!showSubject}
          initial={{
            title: r.title,
            date: r.date,
            time: r.time ?? null,
            isExam: isExamReminder(r),
            subjectId: r.subjectId ?? null
          }}
          onCancel={() => setEditing(false)}
          onSubmit={(d) => {
            updateReminder(r.id, d)
            setEditing(false)
          }}
        />
      </li>
    )
  }

  const exam = isExamReminder(r)
  const d = daysLeft(r.date)
  const pendingExam = exam && !r.done && d !== null && d >= 0
  const urgency = pendingExam ? urgencyOf(d) : 'normal'
  const overdue = !r.done && d !== null && d < 0
  const dueToday = !r.done && d === 0

  // Pospone a mañana (o un día más si ya era futuro)
  const snooze = (): void => {
    const base = r.date && r.date > localDateStr() ? r.date : null
    updateReminder(r.id, { date: addDays(1, base) })
  }

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className={`group flex items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-accent-soft/60 ${
        urgency === 'critical' ? 'bg-accent-soft' : ''
      }`}
    >
      <button
        onClick={() => updateReminder(r.id, { done: !r.done })}
        aria-label={
          r.done ? `Marcar "${r.title}" como pendiente` : `Marcar "${r.title}" como hecho`
        }
        aria-pressed={r.done}
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition hover:scale-110 ${
          r.done ? 'border-accent bg-accent text-bg' : 'border-line hover:border-accent'
        }`}
      >
        {r.done && <Check size={12} />}
      </button>
      <div
        className="min-w-0 flex-1"
        title={`${r.title} (doble clic para editar)`}
        onDoubleClick={() => setEditing(true)}
      >
        <p className={`truncate text-sm ${r.done ? 'text-muted line-through' : ''}`}>
          {exam && (
            <GraduationCap
              size={13}
              className="mr-1 inline text-accent-strong"
              aria-label="Examen"
            />
          )}
          {r.title}
        </p>
        {(d !== null || (showSubject && subject)) && (
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            {showSubject && subject && (
              <>
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: subject.color }}
                />
                <span className="truncate max-w-24">{subject.name}</span>
                <span>·</span>
              </>
            )}
            {r.date && (
              <span>
                {formatFullDate(r.date)}
                {r.time ? ` · ${r.time}` : ''}
              </span>
            )}
            {d !== null && !r.done && (
              <span
                className={`rounded-md px-1.5 py-0.2 text-[10px] font-semibold ${
                  urgency === 'critical'
                    ? 'bg-red-500/15 text-red-500'
                    : dueToday
                      ? 'bg-accent text-bg'
                      : overdue
                        ? 'bg-line text-muted italic'
                        : 'bg-accent-soft text-accent-strong'
                }`}
              >
                {urgency === 'critical' && '⚠ '}
                {d > 1
                  ? `faltan ${d} días`
                  : d === 1
                    ? 'mañana (1 día)'
                    : d === 0
                      ? 'hoy'
                      : `hace ${-d} d · vencido`}
              </span>
            )}
            {r.grade !== undefined && r.grade !== null && (
              <span className="rounded-md bg-accent-soft px-1.5 py-0.2 text-[10px] font-bold text-accent-strong">
                Nota: {fmtScore(r.grade)}
              </span>
            )}
          </p>
        )}
      </div>
      <div className="flex gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
        {!r.done && r.date && !r.isExam && (
          <button
            onClick={snooze}
            aria-label="Posponer un día"
            title="Posponer un día"
            className="rounded p-1 text-muted hover:bg-accent-soft hover:text-ink"
          >
            <AlarmClockPlus size={14} />
          </button>
        )}
        <button
          onClick={() => setEditing(true)}
          aria-label="Editar"
          title="Editar"
          className="rounded p-1 text-muted hover:bg-accent-soft hover:text-ink"
        >
          <Pencil size={14} />
        </button>
        <button
          onClick={() => deleteReminder(r.id)}
          aria-label="Eliminar"
          title="Eliminar"
          className="rounded p-1 text-muted hover:bg-accent-soft hover:text-red-500"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </motion.li>
  )
}
