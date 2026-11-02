import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, ChevronDown, Sparkles } from 'lucide-react'
import { useData } from '../../context/DataContext'
import { EXAM_ALERT_DAYS, isExamReminder, upcomingExams } from '../../lib/exams'
import ReminderForm from './ReminderForm'
import ReminderItem from './ReminderItem'

const OPEN_KEY = 'study-center:reminders-open'

/** Widget anclado en la esquina inferior derecha: recordatorios y exámenes. */
export default function RemindersWidget(): React.JSX.Element {
  const { reminders, addReminder, deleteReminder } = useData()
  const [open, setOpen] = useState(() => {
    try {
      const saved = localStorage.getItem(OPEN_KEY)
      if (saved !== null) return saved === '1'
    } catch {
      /* ignore */
    }
    return window.innerWidth >= 1024
  })

  const toggleOpen = (): void => {
    setOpen((prev) => {
      const next = !prev
      try {
        localStorage.setItem(OPEN_KEY, next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const { pendingCount, completedNonExams, soon, sorted } = useMemo(() => {
    let pend = 0
    const compNonEx: typeof reminders = []
    for (const r of reminders) {
      if (!r.done) pend++
      else if (!isExamReminder(r)) compNonEx.push(r)
    }
    const soonCount = upcomingExams(reminders, EXAM_ALERT_DAYS).length
    const list = [...reminders].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1
      const aExam = isExamReminder(a)
      const bExam = isExamReminder(b)
      if (aExam !== bExam) return aExam ? -1 : 1
      return (a.date ?? '9999').localeCompare(b.date ?? '9999')
    })
    return {
      pendingCount: pend,
      completedNonExams: compNonEx,
      soon: soonCount,
      sorted: list
    }
  }, [reminders])

  const clearCompletedTasks = (e: React.MouseEvent): void => {
    e.stopPropagation()
    for (const r of completedNonExams) {
      deleteReminder(r.id)
    }
  }

  return (
    <aside
      className={`glass fixed right-4 bottom-4 z-40 max-w-[calc(100vw-2rem)] overflow-hidden shadow-xl transition-[width] duration-200 ${
        open ? 'w-84' : 'w-auto'
      } ${soon > 0 && !open ? 'border-accent-strong' : ''}`}
    >
      <div className="flex items-center">
        <button
          type="button"
          onClick={toggleOpen}
          aria-expanded={open}
          className="flex flex-1 items-center gap-2 px-4 py-2.5 text-left"
        >
          <span className={`text-accent-strong ${soon > 0 ? 'animate-bell-wiggle' : ''}`}>
            <Bell size={17} />
          </span>
          <span className="flex-1 text-sm font-semibold">Recordatorios</span>
          {soon > 0 && (
            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-strong">
              {soon} examen{soon > 1 ? 'es' : ''}
            </span>
          )}
          {pendingCount > 0 && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-bg">
              {pendingCount}
            </span>
          )}
          <ChevronDown size={15} className={`text-muted transition ${open ? '' : '-rotate-90'}`} />
        </button>

        {open && completedNonExams.length > 0 && (
          <button
            type="button"
            onClick={clearCompletedTasks}
            title={`Limpiar ${completedNonExams.length} recordatorio(s) ya completado(s)`}
            className="mr-3 flex items-center gap-1 rounded-lg bg-accent-soft/70 px-2 py-1 text-[10px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
          >
            <Sparkles size={11} /> Limpiar ({completedNonExams.length})
          </button>
        )}
      </div>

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
