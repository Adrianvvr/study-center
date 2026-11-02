import { motion } from 'framer-motion'
import { useData } from '../../context/DataContext'
import { formatMinutes, lastDays, localDateStr } from '../../lib/dates'

const WEEKDAYS = ['D', 'L', 'M', 'X', 'J', 'V', 'S']

/** Gráfica de los últimos 7 días y reparto por asignatura. */
export default function StudyStats({
  onOpenSubject
}: {
  onOpenSubject?: (subjectId: string) => void
}): React.JSX.Element {
  const { sessions, subjects } = useData()
  const days = lastDays(7)
  const today = localDateStr()

  const perDay = days.map((d) => ({
    date: d,
    minutes: sessions.filter((s) => s.date === d).reduce((a, s) => a + s.minutes, 0)
  }))
  const max = Math.max(60, ...perDay.map((d) => d.minutes))
  const weekTotal = perDay.reduce((a, d) => a + d.minutes, 0)

  const weekSet = new Set(days)
  const bySubject = [
    ...subjects.map((s) => ({ id: s.id as string | null, name: s.name, color: s.color })),
    { id: null, name: 'Sin asignatura', color: 'var(--muted)' }
  ]
    .map((s) => ({
      ...s,
      minutes: sessions
        .filter((x) => weekSet.has(x.date) && x.subjectId === s.id)
        .reduce((a, x) => a + x.minutes, 0)
    }))
    .filter((s) => s.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes)

  return (
    <section className="glass space-y-5 p-5">
      <header className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-muted">Últimos 7 días</h2>
        <span className="text-sm">
          <strong className="text-accent-strong">{formatMinutes(weekTotal)}</strong> de estudio
        </span>
      </header>

      <div className="flex h-32 items-end gap-3">
        {perDay.map((d) => (
          <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
            <span className="text-[10px] text-muted">
              {d.minutes > 0 ? formatMinutes(d.minutes) : ''}
            </span>
            <div className="flex w-full flex-1 items-end">
              <motion.div
                initial={{ height: 0 }}
                animate={{ height: `${Math.max(4, (d.minutes / max) * 100)}%` }}
                transition={{ type: 'spring', stiffness: 120, damping: 18 }}
                className={`w-full rounded-t-lg ${d.minutes ? 'bg-accent' : 'bg-line'} ${
                  d.date === today ? 'ring-2 ring-accent-strong' : ''
                }`}
              />
            </div>
            <span className="text-xs text-muted">
              {WEEKDAYS[new Date(d.date + 'T00:00:00').getDay()]}
            </span>
          </div>
        ))}
      </div>

      {bySubject.length > 0 ? (
        <ul className="space-y-2">
          {bySubject.map((s) => (
            <li key={s.id ?? 'none'} className="flex items-center gap-3 text-sm">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
              {s.id && onOpenSubject ? (
                <button
                  type="button"
                  onClick={() => onOpenSubject(s.id!)}
                  className="flex-1 truncate text-left font-medium hover:text-accent-strong hover:underline"
                >
                  {s.name}
                </button>
              ) : (
                <span className="flex-1 truncate">{s.name}</span>
              )}
              <span className="text-muted">{formatMinutes(s.minutes)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">
          Completa una sesión de Pomodoro para ver aquí tu progreso ✨
        </p>
      )}
    </section>
  )
}
