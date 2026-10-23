import { CalendarClock } from 'lucide-react'
import { useData } from '../context/DataContext'
import { daysLabel, daysLeft, formatMinutes, localDateStr } from '../lib/dates'
import StudyStats from '../components/subjects/StudyStats'
import type { PageId } from '../lib/nav'
import { useSettings } from '../context/SettingsContext'

function greeting(): string {
  const h = new Date().getHours()
  if (h < 6) return 'Buenas noches'
  if (h < 13) return 'Buenos días'
  if (h < 21) return 'Buenas tardes'
  return 'Buenas noches'
}

export default function HomePage({
  onNavigate
}: {
  onNavigate: (p: PageId) => void
}): React.JSX.Element {
  const { subjects, notes, reminders, sessions } = useData()
  const { settings } = useSettings()
  const name = settings.userName?.trim()
  const todayMin = sessions
    .filter((s) => s.date === localDateStr())
    .reduce((a, s) => a + s.minutes, 0)

  const nextExam = reminders
    .filter((r) => r.isExam && !r.done && (daysLeft(r.date) ?? -1) >= 0)
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))[0]
  const avg = subjects.length
    ? Math.round(subjects.reduce((s, x) => s + x.progress, 0) / subjects.length)
    : 0

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-semibold">
        {greeting()}
        {name ? `, ${name}` : ''} 🌸
      </h1>
      <p className="text-muted">Hoy es un buen día para avanzar un poquito más.</p>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          label="Estudiado hoy"
          value={formatMinutes(todayMin)}
          onClick={() => onNavigate('pomodoro')}
        />
        <Stat label="Asignaturas" value={subjects.length} onClick={() => onNavigate('subjects')} />
        <Stat label="Notas" value={notes.length} onClick={() => onNavigate('notes')} />
        <Stat label="Progreso medio" value={`${avg}%`} onClick={() => onNavigate('subjects')} />
      </div>

      <section className="glass flex items-center gap-4 p-5">
        <CalendarClock className="text-accent-strong" />
        {nextExam && nextExam.date ? (
          <p>
            Próximo examen: <strong>{nextExam.title}</strong>{' '}
            <span className="text-muted">({daysLabel(daysLeft(nextExam.date) ?? 0)})</span>
          </p>
        ) : (
          <p className="text-muted">
            No hay exámenes próximos. Añádelos en el widget de recordatorios.
          </p>
        )}
      </section>

      <StudyStats />
    </div>
  )
}

function Stat({
  label,
  value,
  onClick
}: {
  label: string
  value: string | number
  onClick: () => void
}): React.JSX.Element {
  return (
    <button onClick={onClick} className="glass p-5 text-left transition hover:-translate-y-0.5">
      <p className="text-3xl font-semibold text-accent-strong">{value}</p>
      <p className="text-sm text-muted">{label}</p>
    </button>
  )
}
