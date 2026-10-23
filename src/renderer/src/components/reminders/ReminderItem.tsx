import { useState } from 'react'
import { motion } from 'framer-motion'
import { AlarmClockPlus, Check, GraduationCap, Pencil, Trash2 } from 'lucide-react'
import type { Reminder } from '../../../../shared/types'
import { useData } from '../../context/DataContext'
import { addDays, daysLabel, daysLeft, localDateStr } from '../../lib/dates'
import { urgencyOf } from '../../lib/exams'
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
            isExam: r.isExam,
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

  const d = daysLeft(r.date)
  const pendingExam = r.isExam && !r.done && d !== null && d >= 0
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
        aria-label={r.done ? 'Marcar como pendiente' : 'Marcar como hecho'}
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition hover:scale-110 ${
          r.done ? 'border-accent bg-accent text-bg' : 'border-line hover:border-accent'
        }`}
      >
        {r.done && <Check size={12} />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm ${r.done ? 'text-muted line-through' : ''}`}>
          {r.isExam && (
            <GraduationCap size={13} className="mr-1 inline text-accent-strong" aria-label="Examen" />
          )}
          {r.title}
        </p>
        {(d !== null || (showSubject && subject)) && (
          <p className="flex items-center gap-1.5 truncate text-xs text-muted">
            {showSubject && subject && (
              <>
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: subject.color }}
                />
                <span className="truncate">{subject.name}</span>
                {d !== null && <span>·</span>}
              </>
            )}
            {d !== null && (
              <span
                className={
                  urgency !== 'normal' || dueToday
                    ? 'font-semibold text-accent-strong'
                    : overdue
                      ? 'italic'
                      : ''
                }
              >
                {urgency === 'critical' && '⚠ '}
                {daysLabel(d)}
                {overdue && ' · atrasado'}
              </span>
            )}
          </p>
        )}
      </div>
      <div className="flex gap-1.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
        {!r.done && r.date && !r.isExam && (
          <button
            onClick={snooze}
            aria-label="Posponer un día"
            title="Posponer un día"
            className="text-muted hover:text-ink"
          >
            <AlarmClockPlus size={14} />
          </button>
        )}
        <button
          onClick={() => setEditing(true)}
          aria-label="Editar"
          title="Editar"
          className="text-muted hover:text-ink"
        >
          <Pencil size={14} />
        </button>
        <button
          onClick={() => deleteReminder(r.id)}
          aria-label="Eliminar"
          title="Eliminar"
          className="text-muted hover:text-ink"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </motion.li>
  )
}
