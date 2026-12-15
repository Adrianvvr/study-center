import { useState } from 'react'
import { Check, Pause, Play, RotateCcw, SkipForward } from 'lucide-react'
import { useSubjects } from '../../context/DataContext'
import { usePomodoro, useRemaining, type Phase } from '../../context/PomodoroContext'
import { useSettings } from '../../context/SettingsContext'

const PHASES: { id: Phase; label: string; shortLabel: string }[] = [
  { id: 'study', label: 'Estudio', shortLabel: 'Estudio' },
  { id: 'short', label: 'Descanso corto', shortLabel: 'Corto' },
  { id: 'long', label: 'Descanso largo', shortLabel: 'Largo' }
]

const R = 120
const C = 2 * Math.PI * R

export default function PomodoroTimer(): React.JSX.Element {
  const {
    phase,
    running,
    total,
    sessions,
    subjectId,
    setSubjectId,
    start,
    pause,
    reset,
    skip,
    setPhase,
    logElapsedStudy
  } = usePomodoro()
  const remaining = useRemaining()
  const subjects = useSubjects()
  const perCycle = useSettings().settings.pomodoro.sessionsBeforeLongBreak
  const [savedMinNotice, setSavedMinNotice] = useState<number | null>(null)

  const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
  const ss = String(Math.floor(remaining % 60)).padStart(2, '0')
  const progress = total > 0 ? 1 - remaining / total : 0
  const elapsedMin = phase === 'study' ? Math.floor(Math.max(0, total - remaining) / 60) : 0
  const doneInCycle = sessions % perCycle

  return (
    <section className="glass flex flex-col items-center gap-4 p-4 sm:gap-5 sm:p-6 lg:p-8">
      <select
        value={subjects.some((s) => s.id === subjectId) ? (subjectId ?? '') : ''}
        onChange={(e) => setSubjectId(e.target.value || null)}
        aria-label="Asignatura que estudias"
        className="w-full max-w-xs truncate rounded-xl border border-line bg-surface-strong px-3 py-2 text-sm outline-none focus:border-accent"
      >
        <option value="">¿Qué estudias? (sin asignatura)</option>
        {subjects.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <div role="tablist" className="grid w-full max-w-sm grid-cols-3 gap-1 rounded-full bg-accent-soft p-1">
        {PHASES.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={phase === p.id}
            onClick={() => setPhase(p.id)}
            className={`rounded-full px-2 py-1.5 text-center text-xs font-medium transition sm:px-3 ${
              phase === p.id ? 'bg-accent text-bg shadow' : 'text-muted hover:text-ink'
            }`}
          >
            <span className="sm:hidden">{p.shortLabel}</span>
            <span className="hidden sm:inline">{p.label}</span>
          </button>
        ))}
      </div>

      <div className="relative h-56 w-56 sm:h-64 sm:w-64 lg:h-72 lg:w-72">
        <svg viewBox="0 0 280 280" className="-rotate-90">
          <circle cx="140" cy="140" r={R} fill="none" stroke="var(--border)" strokeWidth="10" />
          <circle
            cx="140"
            cy="140"
            r={R}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - progress)}
            style={{
              transition: running ? 'stroke-dashoffset 1s linear' : 'stroke-dashoffset 0.3s ease'
            }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-5xl font-semibold tabular-nums sm:text-6xl">
            {mm}:{ss}
          </span>
          <span className="mt-1 text-xs text-muted sm:text-sm">
            {phase === 'study' ? 'Concéntrate ✨' : 'Respira y descansa ☕'}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-4 sm:gap-5">
        <button
          onClick={reset}
          aria-label="Reiniciar fase"
          title="Reiniciar fase (Alt+R)"
          aria-keyshortcuts="Alt+R"
          className="rounded-full bg-accent-soft p-3.5 text-accent-strong transition hover:scale-110"
        >
          <RotateCcw size={20} />
        </button>
        <button
          onClick={running ? pause : start}
          aria-label={running ? 'Pausar' : 'Iniciar'}
          title={running ? 'Pausar (Espacio)' : 'Iniciar (Espacio)'}
          aria-keyshortcuts="Space"
          className="rounded-full bg-accent p-4 text-bg shadow-lg transition hover:scale-105 active:scale-95 sm:p-5"
        >
          {running ? <Pause size={26} /> : <Play size={26} />}
        </button>
        <button
          onClick={skip}
          aria-label="Saltar fase"
          title="Saltar fase (Alt+S)"
          aria-keyshortcuts="Alt+S"
          className="rounded-full bg-accent-soft p-3.5 text-accent-strong transition hover:scale-110"
        >
          <SkipForward size={20} />
        </button>
      </div>

      {elapsedMin >= 1 && (
        <button
          type="button"
          onClick={() => {
            const logged = logElapsedStudy()
            if (logged > 0) {
              setSavedMinNotice(logged)
              setTimeout(() => setSavedMinNotice(null), 3500)
            }
          }}
          title="Guarda los minutos que llevas en esta sesión dentro de tus estadísticas y reinicia el reloj"
          className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-1 text-xs font-medium text-accent-strong transition hover:border-accent hover:bg-accent-soft"
        >
          <Check size={13} /> Registrar {elapsedMin} min estudiados y reiniciar
        </button>
      )}

      {savedMinNotice !== null && (
        <p role="status" className="text-xs font-medium text-accent-strong">
          ✓ +{savedMinNotice} min añadidos a tu historial de hoy
        </p>
      )}

      <div className="flex items-center gap-2" aria-label="Progreso del ciclo">
        {Array.from({ length: perCycle }, (_, i) => (
          <span
            key={i}
            className={`h-2.5 w-2.5 rounded-full transition ${
              i < doneInCycle ? 'bg-accent' : 'bg-line'
            }`}
          />
        ))}
        <span className="ml-2 text-xs text-muted">{sessions} hoy</span>
      </div>
    </section>
  )
}
