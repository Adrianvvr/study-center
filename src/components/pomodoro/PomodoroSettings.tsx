import { useState } from 'react'
import { useSettings } from '../../context/SettingsContext'
import type { Settings } from '../../shared/types'

type Key = keyof Settings['pomodoro']

const FIELDS: { key: Key; label: string; unit: string; min: number; max: number }[] = [
  { key: 'studyMinutes', label: 'Estudio', unit: 'min', min: 1, max: 180 },
  { key: 'shortBreakMinutes', label: 'Descanso corto', unit: 'min', min: 1, max: 60 },
  { key: 'longBreakMinutes', label: 'Descanso largo', unit: 'min', min: 1, max: 120 },
  { key: 'sessionsBeforeLongBreak', label: 'Sesiones hasta el largo', unit: '', min: 2, max: 10 }
]

const PRESETS: { label: string; study: number; short: number; long: number; cycles: number }[] = [
  { label: 'Clásico 25/5', study: 25, short: 5, long: 15, cycles: 4 },
  { label: 'Profundo 50/10', study: 50, short: 10, long: 20, cycles: 3 },
  { label: 'Intensivo 90/15', study: 90, short: 15, long: 30, cycles: 2 }
]

export default function PomodoroSettings({
  compact = false
}: {
  compact?: boolean
}): React.JSX.Element {
  const { settings, updatePomodoro } = useSettings()
  const [drafts, setDrafts] = useState<Partial<Record<Key, string>>>({})

  const commitField = (f: (typeof FIELDS)[number]): void => {
    const raw = drafts[f.key]
    setDrafts((prev) => {
      const next = { ...prev }
      delete next[f.key]
      return next
    })
    if (raw === undefined || raw.trim() === '') return
    const n = Math.round(Number(raw))
    if (!Number.isFinite(n)) return
    const clamped = Math.min(f.max, Math.max(f.min, n))
    updatePomodoro({ [f.key]: clamped })
  }

  return (
    <section className={compact ? 'space-y-3' : 'glass space-y-3.5 p-4 sm:space-y-4 sm:p-6'}>
      <div className="space-y-2">
        {!compact && <h2 className="text-sm font-semibold text-muted">Personalizar</h2>}
        <div className={compact ? 'flex flex-wrap gap-1.5' : 'grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap'}>
          {PRESETS.map((p) => {
            const active =
              settings.pomodoro.studyMinutes === p.study &&
              settings.pomodoro.shortBreakMinutes === p.short &&
              settings.pomodoro.longBreakMinutes === p.long
            return (
              <button
                key={p.label}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setDrafts({})
                  updatePomodoro({
                    studyMinutes: p.study,
                    shortBreakMinutes: p.short,
                    longBreakMinutes: p.long,
                    sessionsBeforeLongBreak: p.cycles
                  })
                }}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  active ? 'bg-accent text-bg' : 'bg-accent-soft text-muted hover:text-ink'
                }`}
              >
                {p.label}
              </button>
            )
          })}
        </div>
      </div>

      {FIELDS.map((f) => {
        const displayVal = drafts[f.key] ?? String(settings.pomodoro[f.key])
        return (
          <label
            key={f.key}
            className={`flex items-center justify-between gap-3 ${compact ? 'text-xs' : 'text-sm'}`}
          >
            <span>{f.label}</span>
            <span className="flex items-center gap-1.5">
              <input
                type="number"
                min={f.min}
                max={f.max}
                value={displayVal}
                onFocus={(e) => {
                  setDrafts((prev) => ({ ...prev, [f.key]: String(settings.pomodoro[f.key]) }))
                  e.currentTarget.select()
                }}
                onChange={(e) => {
                  const val = e.target.value
                  setDrafts((prev) => ({ ...prev, [f.key]: val }))
                  const n = Math.round(Number(val))
                  if (val.trim() !== '' && Number.isFinite(n) && n >= f.min && n <= f.max) {
                    updatePomodoro({ [f.key]: n })
                  }
                }}
                onBlur={() => commitField(f)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                  if (e.key === 'Escape') {
                    setDrafts((prev) => {
                      const next = { ...prev }
                      delete next[f.key]
                      return next
                    })
                    e.currentTarget.blur()
                  }
                }}
                className={`rounded-lg border border-line bg-surface-strong px-2 py-1 text-center outline-none focus:border-accent ${
                  compact ? 'w-16 text-xs' : 'w-20'
                }`}
              />
              <span className="w-7 text-xs text-muted">{f.unit}</span>
            </span>
          </label>
        )
      })}
    </section>
  )
}
