import { memo, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlarmClock, X } from 'lucide-react'
import { useReminders } from '../../context/DataContext'
import { daysLabel } from '../../lib/dates'
import { EXAM_ALERT_DAYS, upcomingExams, urgencyOf } from '../../lib/exams'

/** Aviso superior cuando hay un examen en los próximos días. Se puede cerrar por sesión. */
const ExamBanner = memo(function ExamBanner({
  onOpenAgenda
}: {
  onOpenAgenda?: () => void
}): React.JSX.Element {
  const reminders = useReminders()
  const [dismissed, setDismissed] = useState<string | null>(null)

  const exams = useMemo(() => upcomingExams(reminders, EXAM_ALERT_DAYS), [reminders])
  const next = exams[0]
  const visible = next && dismissed !== next.reminder.id
  const critical = next && urgencyOf(next.days) === 'critical'

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="alert"
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          className={`glass mb-4 flex items-center gap-3 px-4 py-3 text-sm ${
            critical ? 'border-accent-strong' : ''
          }`}
        >
          <motion.span
            animate={critical ? { rotate: [0, -15, 15, -10, 10, 0] } : {}}
            transition={{ repeat: Infinity, duration: 1.4, repeatDelay: 2 }}
            className="text-accent-strong"
          >
            <AlarmClock size={18} />
          </motion.span>
          <button
            type="button"
            onClick={onOpenAgenda}
            title="Ver en la Agenda"
            className="min-w-0 flex-1 text-left transition hover:text-accent-strong [overflow-wrap:anywhere]"
          >
            <strong>{next.reminder.title}</strong>{' '}
            <span className="text-muted">
              {daysLabel(next.days)}
              {exams.length > 1 && ` · y ${exams.length - 1} examen(es) más esta semana`}
            </span>
          </button>
          <button
            onClick={() => setDismissed(next.reminder.id)}
            aria-label="Cerrar aviso"
            title="Ocultar aviso"
            className="rounded-lg p-1 text-muted hover:bg-accent-soft hover:text-ink"
          >
            <X size={16} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
})

export default ExamBanner
