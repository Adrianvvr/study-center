import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, ChevronDown } from 'lucide-react'
import { useData } from '../../context/DataContext'
import { EXAM_ALERT_DAYS, upcomingExams } from '../../lib/exams'
import ReminderForm from './ReminderForm'
import ReminderItem from './ReminderItem'

/** Widget anclado en la esquina inferior derecha: recordatorios y exámenes. */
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
      className={`glass fixed right-4 bottom-4 z-40 w-84 max-w-[calc(100vw-2rem)] overflow-hidden shadow-xl ${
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
            <ul className="max-h-64 space-y-1.5 overflow-y-auto px-3 py-1">
              {sorted.length === 0 && (
                <li className="px-1 py-3 text-xs text-muted">Nada pendiente ✨</li>
              )}
              {sorted.map((r) => (
                <ReminderItem key={r.id} r={r} showSubject={true} />
              ))}
            </ul>

            <div className="mt-2 border-t border-line p-3">
              <ReminderForm
                initial={{ title: '', date: null, isExam: false, subjectId: null }}
                onSubmit={(d) => addReminder(d)}
                placeholder="Nuevo recordatorio…"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  )
}
