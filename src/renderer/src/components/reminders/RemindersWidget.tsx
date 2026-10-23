import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, CalendarClock, Check, ChevronDown, Pencil, Plus, Trash2, X } from 'lucide-react'
import type { Reminder } from '../../../../shared/types'
import { useData } from '../../context/DataContext'
import { daysLabel, daysLeft } from '../../lib/dates'
import { EXAM_ALERT_DAYS, upcomingExams, urgencyOf } from '../../lib/exams'

interface Draft {
  title: string
  date: string | null
  isExam: boolean
}

/** Formulario compartido para crear y editar. Enter guarda, Esc cancela. */
function ReminderForm({
  initial,
  onSubmit,
  onCancel,
  editing = false
}: {
  initial: Draft
  onSubmit: (d: Draft) => void
  onCancel?: () => void
  editing?: boolean
}): React.JSX.Element {
  const [title, setTitle] = useState(initial.title)
  const [date, setDate] = useState(initial.date ?? '')
  const [isExam, setIsExam] = useState(initial.isExam)

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!title.trim()) return
    onSubmit({ title: title.trim(), date: date || null, isExam: isExam && !!date })
    if (!editing) {
      setTitle('')
      setDate('')
      setIsExam(false)
    }
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && onCancel) {
          e.stopPropagation()
          onCancel()
        }
      }}
      className="space-y-2"
    >
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Nuevo recordatorio…"
        autoFocus={editing}
        className="w-full rounded-lg border border-line bg-surface-strong px-3 py-1.5 text-sm outline-none focus:border-accent"
      />
      <div className="flex items-center gap-2">
        <input
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value)
            if (!e.target.value) setIsExam(false)
          }}
          className="min-w-0 flex-1 rounded-lg border border-line bg-surface-strong px-2 py-1 text-xs outline-none"
        />
        <label className="flex items-center gap-1 text-xs text-muted">
          <input
            type="checkbox"
            checked={isExam}
            onChange={(e) => setIsExam(e.target.checked)}
            disabled={!date}
          />
          Examen
        </label>
        {editing && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancelar"
            className="rounded-lg bg-accent-soft p-1.5 text-muted transition hover:text-ink"
          >
            <X size={16} />
          </button>
        )}
        <button
          type="submit"
          aria-label={editing ? 'Guardar' : 'Añadir'}
          className="rounded-lg bg-accent p-1.5 text-bg transition hover:scale-105"
        >
          {editing ? <Check size={16} /> : <Plus size={16} />}
        </button>
      </div>
    </form>
  )
}

function ReminderRow({ r }: { r: Reminder }): React.JSX.Element {
  const { updateReminder, deleteReminder } = useData()
  const [editing, setEditing] = useState(false)

  if (editing) {
    return (
      <li className="rounded-lg bg-accent-soft/50 p-2">
        <ReminderForm
          editing
          initial={{ title: r.title, date: r.date, isExam: r.isExam }}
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

  return (
    <li
      className={`group flex items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-accent-soft/60 ${
        urgency === 'critical' ? 'bg-accent-soft' : ''
      }`}
    >
      <button
        onClick={() => updateReminder(r.id, { done: !r.done })}
        aria-label="Marcar como hecho"
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
          r.done ? 'border-accent bg-accent text-bg' : 'border-line'
        }`}
      >
        {r.done && <Check size={12} />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm ${r.done ? 'text-muted line-through' : ''}`}>
          {r.isExam && <CalendarClock size={12} className="mr-1 inline" />}
          {r.title}
        </p>
        {d !== null && (
          <p
            className={`text-xs ${
              urgency !== 'normal'
                ? 'font-semibold text-accent-strong'
                : overdue
                  ? 'text-muted italic'
                  : 'text-muted'
            }`}
          >
            {urgency === 'critical' && '⚠ '}
            {daysLabel(d)}
            {overdue && ' · vencido'}
          </p>
        )}
      </div>
      <div className="flex gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
        <button
          onClick={() => setEditing(true)}
          aria-label="Editar"
          className="text-muted hover:text-ink"
        >
          <Pencil size={14} />
        </button>
        <button
          onClick={() => deleteReminder(r.id)}
          aria-label="Eliminar"
          className="text-muted hover:text-ink"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </li>
  )
}

/** Widget anclado en la esquina inferior derecha: exámenes y recordatorios permanentes. */
export default function RemindersWidget(): React.JSX.Element {
  const { reminders, addReminder } = useData()
  const [open, setOpen] = useState(true)

  const pending = reminders.filter((r) => !r.done)
  const soon = upcomingExams(reminders, EXAM_ALERT_DAYS).length
  // Exámenes primero por fecha, luego el resto
  const sorted = [...reminders].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1
    if (a.isExam !== b.isExam) return a.isExam ? -1 : 1
    return (a.date ?? '9999').localeCompare(b.date ?? '9999')
  })

  return (
    <aside
      className={`glass fixed right-4 bottom-4 z-40 w-80 overflow-hidden shadow-xl ${
        soon > 0 && !open ? 'border-accent-strong' : ''
      }`}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-3 text-left"
      >
        <motion.span
          animate={soon > 0 ? { rotate: [0, -18, 18, -12, 12, 0] } : {}}
          transition={{ repeat: Infinity, duration: 1.2, repeatDelay: 3 }}
          className="text-accent-strong"
        >
          <Bell size={18} />
        </motion.span>
        <span className="flex-1 text-sm font-semibold">Recordatorios</span>
        {soon > 0 && (
          <span className="rounded-full bg-accent-soft px-2 text-xs font-semibold text-accent-strong">
            {soon} examen{soon > 1 ? 'es' : ''} cerca
          </span>
        )}
        {pending.length > 0 && (
          <span className="rounded-full bg-accent px-2 text-xs font-semibold text-bg">
            {pending.length}
          </span>
        )}
        <ChevronDown size={16} className={`text-muted transition ${open ? '' : '-rotate-90'}`} />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <ul className="max-h-60 space-y-1 overflow-y-auto px-3">
              {sorted.length === 0 && (
                <li className="px-1 py-3 text-xs text-muted">Nada pendiente ✨</li>
              )}
              {sorted.map((r) => (
                <ReminderRow key={r.id} r={r} />
              ))}
            </ul>

            <div className="mt-2 border-t border-line p-3">
              <ReminderForm
                initial={{ title: '', date: null, isExam: false }}
                onSubmit={(d) => addReminder(d)}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  )
}
