import { memo, useMemo, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, Sparkles, X } from 'lucide-react'
import { useDataActions, useReminders, useSubjects } from '../../context/DataContext'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import { EXAM_ALERT_DAYS, isExamReminder, upcomingExams } from '../../lib/exams'
import ReminderForm from './ReminderForm'
import ReminderItem from './ReminderItem'

/** Disparador de la barra lateral: campana (animada si hay examen cercano) + contadores. */
export const RemindersTrigger = memo(function RemindersTrigger({
  compact,
  open,
  onToggle
}: {
  compact: boolean
  open: boolean
  onToggle: () => void
}): React.JSX.Element {
  const reminders = useReminders()
  const { pending, soon } = useMemo(() => {
    let pendingCount = 0
    for (const r of reminders) if (!r.done) pendingCount++
    return {
      pending: pendingCount,
      soon: upcomingExams(reminders, EXAM_ALERT_DAYS).length
    }
  }, [reminders])

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-keyshortcuts="Control+Shift+R"
      aria-label={`Recordatorios: ${pending} pendientes${soon ? `, ${soon} exámenes próximos` : ''}`}
      title="Recordatorios (Ctrl+Mayús+R)"
      className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
        compact ? 'justify-center' : 'justify-center md:justify-start'
      } ${open ? 'bg-accent-soft text-accent-strong' : 'text-muted hover:text-ink'}`}
    >
      <span className={`relative ${soon > 0 ? 'animate-bell-wiggle text-accent-strong' : ''}`}>
        <Bell size={20} />
        {pending > 0 && (
          <span
            className={`absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-bg ${
              compact ? '' : 'md:hidden'
            }`}
          >
            {pending}
          </span>
        )}
      </span>
      {!compact && (
        <>
          <span className="hidden flex-1 text-left md:inline">Recordatorios</span>
          {pending > 0 && (
            <span className="hidden rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-bg md:inline">
              {pending}
            </span>
          )}
        </>
      )}
    </button>
  )
})

function RemindersDrawerPanel({ onClose }: { onClose: () => void }): React.JSX.Element {
  const reminders = useReminders()
  const subjects = useSubjects()
  const { addReminder, deleteReminder } = useDataActions()
  const drawerRef = useRef<HTMLElement>(null)
  useDialogA11y(true, onClose, drawerRef)

  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects])

  const { completedNonExams, sorted, pendingCount } = useMemo(() => {
    const compNonEx: typeof reminders = []
    let pending = 0
    for (const r of reminders) {
      if (!r.done) pending++
      else if (!isExamReminder(r)) compNonEx.push(r)
    }
    const list = [...reminders].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1
      const aExam = isExamReminder(a)
      const bExam = isExamReminder(b)
      if (aExam !== bExam) return aExam ? -1 : 1
      return (a.date ?? '9999').localeCompare(b.date ?? '9999')
    })
    return { completedNonExams: compNonEx, sorted: list, pendingCount: pending }
  }, [reminders])

  return (
    <>
      {/* Clic fuera para cerrar (velo sutil solo en móvil para separar barras) */}
      <div
        className="fixed inset-0 z-40 bg-black/35 sm:bg-transparent"
        onClick={onClose}
        aria-hidden
      />
      <motion.aside
        ref={drawerRef}
        key="reminders-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Recordatorios y exámenes"
        tabIndex={-1}
        initial={{ opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 24 }}
        transition={{ duration: 0.18 }}
        className="glass fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] right-[calc(0.75rem+env(safe-area-inset-right,0px))] bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-50 flex w-[22rem] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden bg-surface-strong shadow-2xl outline-none"
      >
        <header className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Bell size={17} className="text-accent-strong" />
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">Recordatorios</h2>
          {pendingCount > 0 && (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-bg">
              {pendingCount}
              <span className="hidden sm:inline"> pendientes</span>
              <span className="sm:hidden"> pend.</span>
            </span>
          )}
          {completedNonExams.length > 0 && (
            <button
              type="button"
              onClick={() => completedNonExams.forEach((r) => deleteReminder(r.id))}
              title={`Limpiar ${completedNonExams.length} recordatorio(s) ya completado(s)`}
              className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-accent-soft px-2 py-1 text-[10px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
            >
              <Sparkles size={11} /> Limpiar ({completedNonExams.length})
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar recordatorios"
            className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink"
          >
            <X size={16} />
          </button>
        </header>

        <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-2">
          {sorted.length === 0 && (
            <li className="px-1 py-6 text-center text-xs text-muted">Nada pendiente ✨</li>
          )}
          {sorted.map((r) => (
            <ReminderItem
              key={r.id}
              r={r}
              showSubject={true}
              subject={r.subjectId ? subjectById.get(r.subjectId) : undefined}
            />
          ))}
        </ul>

        <div className="border-t border-line p-3">
          <ReminderForm
            initial={{ title: '', date: null, isExam: false, subjectId: null }}
            onSubmit={(d) => addReminder(d)}
            placeholder="Nuevo recordatorio…"
          />
        </div>
      </motion.aside>
    </>
  )
}

/**
 * Cajón lateral de recordatorios y exámenes. Se abre desde la barra lateral
 * (o con Ctrl+Mayús+R) y, al ser temporal, nunca tapa de forma permanente el contenido.
 */
const RemindersWidget = memo(function RemindersWidget({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): React.JSX.Element {
  return <AnimatePresence>{open && <RemindersDrawerPanel onClose={onClose} />}</AnimatePresence>
})

export default RemindersWidget
