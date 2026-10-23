import { useSettings } from '../../context/SettingsContext'
import type { Settings } from '../../../../shared/types'

type Key = keyof Settings['pomodoro']

const FIELDS: { key: Key; label: string; unit: string; min: number; max: number }[] = [
  { key: 'studyMinutes', label: 'Estudio', unit: 'min', min: 1, max: 180 },
  { key: 'shortBreakMinutes', label: 'Descanso corto', unit: 'min', min: 1, max: 60 },
  { key: 'longBreakMinutes', label: 'Descanso largo', unit: 'min', min: 1, max: 120 },
  { key: 'sessionsBeforeLongBreak', label: 'Sesiones hasta el largo', unit: '', min: 2, max: 10 }
]

export default function PomodoroSettings(): React.JSX.Element {
  const { settings, updatePomodoro } = useSettings()

  return (
    <section className="glass space-y-4 p-6">
      <h2 className="text-sm font-semibold text-muted">Personalizar</h2>
      {FIELDS.map((f) => (
        <label key={f.key} className="flex items-center justify-between gap-4 text-sm">
          <span>{f.label}</span>
          <span className="flex items-center gap-2">
            <input
              type="number"
              min={f.min}
              max={f.max}
              value={settings.pomodoro[f.key]}
              onChange={(e) => {
                const n = Math.round(Number(e.target.value))
                if (Number.isFinite(n) && n >= f.min && n <= f.max) updatePomodoro({ [f.key]: n })
              }}
              className="w-20 rounded-lg border border-line bg-surface-strong px-2 py-1 text-center outline-none focus:border-accent"
            />
            <span className="w-8 text-xs text-muted">{f.unit}</span>
          </span>
        </label>
      ))}
    </section>
  )
}
