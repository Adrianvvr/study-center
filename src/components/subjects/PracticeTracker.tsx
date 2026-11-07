import { useId, useMemo, useState } from 'react'
import { Award, Calendar, CheckCircle2, ChevronUp, Plus, Trash2, TrendingUp } from 'lucide-react'
import type { PracticeAttempt } from '../../shared/types'
import { formatFullDate, localDateStr } from '../../lib/dates'
import { fmtScore, practiceStats, sortPracticeAttempts } from '../../lib/subjects'

interface PracticeTrackerProps {
  practice: PracticeAttempt[]
  onUpdatePractice: (list: PracticeAttempt[]) => void
}

export default function PracticeTracker({
  practice,
  onUpdatePractice
}: PracticeTrackerProps): React.JSX.Element {
  const [formOpen, setFormOpen] = useState(false)
  const [date, setDate] = useState(localDateStr())
  const [score, setScore] = useState('')
  const [max, setMax] = useState('10')
  const fieldId = useId()

  const stats = useMemo(() => practiceStats(practice), [practice])
  const sortedPractice = useMemo(() => sortPracticeAttempts(practice), [practice])

  const handleAddAttempt = (e: React.FormEvent): void => {
    e.preventDefault()
    const parsedScore = score.trim() === '' ? null : parseFloat(score.replace(',', '.'))
    const parsedMax = max.trim() === '' ? 10 : parseFloat(max.replace(',', '.'))

    const newAttempt: PracticeAttempt = {
      id: crypto.randomUUID(),
      examId: null,
      date: date || localDateStr(),
      score: parsedScore !== null && !isNaN(parsedScore) ? parsedScore : null,
      max: !isNaN(parsedMax) && parsedMax > 0 ? parsedMax : 10
    }

    onUpdatePractice([newAttempt, ...practice])
    setScore('')
    setDate(localDateStr())
    setFormOpen(false)
  }

  const handleQuickAdd = (): void => {
    const newAttempt: PracticeAttempt = {
      id: crypto.randomUUID(),
      examId: null,
      date: localDateStr(),
      score: null,
      max: 10
    }
    onUpdatePractice([newAttempt, ...practice])
  }

  const handleDeleteAttempt = (id: string): void => {
    onUpdatePractice(practice.filter((p) => p.id !== id))
  }

  return (
    <section className="glass space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-ink">Práctica y Simulacros de Examen</h2>
          <p className="text-xs text-muted">
            Registra cada examen de prueba realizado, con fecha y calificación opcional.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleQuickAdd}
            title="Incrementa el contador en 1 con fecha de hoy"
            className="flex items-center gap-1 rounded-xl bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
          >
            <Plus size={14} /> +1 Rápido
          </button>
          <button
            type="button"
            onClick={() => setFormOpen((o) => !o)}
            aria-expanded={formOpen}
            className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-medium text-bg transition hover:opacity-90"
          >
            {formOpen ? <ChevronUp size={14} /> : <Plus size={14} />}
            <span>Registrar simulacro</span>
          </button>
        </div>
      </div>

      {/* Tarjetas de Métricas */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface-strong/70 p-3 text-center">
          <div className="flex items-center justify-center gap-1 text-accent-strong mb-0.5">
            <CheckCircle2 size={16} />
            <span className="text-2xl font-bold">{stats.count}</span>
          </div>
          <p className="text-xs text-muted">Simulacros realizados</p>
        </div>

        <div className="rounded-xl border border-line bg-surface-strong/70 p-3 text-center">
          <div className="flex items-center justify-center gap-1 text-accent-strong mb-0.5">
            <TrendingUp size={16} />
            <span className="text-2xl font-bold">{stats.avg !== null ? `${stats.avg}%` : '—'}</span>
          </div>
          <p className="text-xs text-muted">Nota media</p>
        </div>

        <div className="rounded-xl border border-line bg-surface-strong/70 p-3 text-center">
          <div className="flex items-center justify-center gap-1 text-accent-strong mb-0.5">
            <Award size={16} />
            <span className="text-2xl font-bold">
              {stats.best !== null ? `${stats.best}%` : '—'}
            </span>
          </div>
          <p className="text-xs text-muted">Mejor resultado</p>
        </div>

        <div className="rounded-xl border border-line bg-surface-strong/70 p-3 text-center">
          <div className="flex items-center justify-center gap-1 text-accent-strong mb-0.5">
            <Calendar size={16} />
            <span className="text-2xl font-bold">
              {stats.last !== null ? `${stats.last}%` : stats.count > 0 ? 'Hecho' : '—'}
            </span>
          </div>
          <p className="text-xs text-muted">Último intento</p>
        </div>
      </div>

      {/* Formulario desplegable */}
      {formOpen && (
        <form
          onSubmit={handleAddAttempt}
          className="rounded-xl border border-accent/40 bg-surface-strong p-4 space-y-3"
        >
          <div className="text-xs font-semibold text-accent-strong">
            Nuevo registro de examen / simulacro
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor={`${fieldId}-date`} className="mb-1 block text-xs text-muted">
                Fecha del intento
              </label>
              <input
                id={`${fieldId}-date`}
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs outline-none focus:border-accent"
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-score`} className="mb-1 block text-xs text-muted">
                Nota obtenida (opcional)
              </label>
              <input
                id={`${fieldId}-score`}
                type="number"
                step="0.01"
                min="0"
                max={max || 10}
                placeholder="ej. 8.5"
                value={score}
                onChange={(e) => setScore(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs outline-none focus:border-accent"
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-max`} className="mb-1 block text-xs text-muted">
                Nota máxima
              </label>
              <input
                id={`${fieldId}-max`}
                type="number"
                step="0.1"
                min="1"
                value={max}
                onChange={(e) => setMax(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs outline-none focus:border-accent"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg bg-surface px-3 py-1.5 text-xs text-muted transition hover:text-ink"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-bg transition hover:opacity-90"
            >
              Guardar simulacro
            </button>
          </div>
        </form>
      )}

      {/* Historial de intentos */}
      {practice.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
          Aún no has registrado simulacros para esta asignatura. Haz clic en &quot;Registrar
          simulacro&quot; para empezar 🎯
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-muted px-1">Historial de intentos:</div>
          <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {sortedPractice.map((p, idx) => {
              const hasScore = p.score !== null
              const percentScore = hasScore && p.max ? Math.round((p.score! / p.max) * 100) : null

              return (
                <li
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-line bg-surface-strong/50 px-3 py-2 text-xs transition hover:bg-surface-strong"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[10px] font-semibold text-accent-strong">
                      #{sortedPractice.length - idx}
                    </span>
                    <span className="font-medium text-ink">{formatFullDate(p.date) || p.date}</span>
                  </div>

                  <div className="flex items-center gap-3">
                    {hasScore ? (
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-ink">
                          {fmtScore(p.score!)} / {fmtScore(p.max)}
                        </span>
                        {percentScore !== null && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              percentScore >= 70
                                ? 'bg-accent text-bg'
                                : percentScore >= 50
                                  ? 'bg-accent-soft text-accent-strong'
                                  : 'bg-line text-muted'
                            }`}
                          >
                            {percentScore}%
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] text-accent-strong">
                        Realizado (sin nota)
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDeleteAttempt(p.id)}
                      aria-label="Eliminar registro"
                      title="Eliminar este intento"
                      className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
