import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarPlus,
  Clock,
  Flame,
  Lightbulb,
  Loader2,
  RefreshCw,
  Sparkles,
  X
} from 'lucide-react'
import type {
  AiError,
  AiProvider,
  PrioritizeScheduleRequest,
  SpacedRepetitionPlan
} from '../../shared/types'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import { useData } from '../../context/DataContext'
import { formatFullDate } from '../../lib/dates'

interface SpacedRepetitionModalProps {
  open: boolean
  onClose: () => void
  request: PrioritizeScheduleRequest | null
}

const PRIORITY_STYLE: Record<'alta' | 'media' | 'baja', { label: string; cls: string }> = {
  alta: {
    label: 'Prioridad alta',
    cls: 'border-red-400/40 bg-red-500/15 text-red-300'
  },
  media: {
    label: 'Prioridad media',
    cls: 'border-amber-400/40 bg-amber-500/15 text-amber-300'
  },
  baja: {
    label: 'Mantenimiento',
    cls: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
  }
}

export default function SpacedRepetitionModal({
  open,
  onClose,
  request
}: SpacedRepetitionModalProps): React.JSX.Element | null {
  const { updateAgendaDay } = useData()
  const modalRef = useRef<HTMLDivElement>(null)
  useDialogA11y(open, onClose, modalRef)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<AiError | null>(null)
  const [plan, setPlan] = useState<SpacedRepetitionPlan | null>(null)
  const [meta, setMeta] = useState<{ provider?: AiProvider; model?: string }>({})
  const [addedToAgenda, setAddedToAgenda] = useState(false)

  const runPlan = useCallback(async (): Promise<void> => {
    if (!request) return
    setLoading(true)
    setError(null)
    setAddedToAgenda(false)

    try {
      const res = await window.api.ai.prioritizeSchedule(request)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setPlan(res.data)
      setMeta({ provider: res.provider, model: res.model })
    } catch {
      setError({
        code: 'UNKNOWN_ERROR',
        message: 'No se pudo generar el plan de repaso. Inténtalo de nuevo.'
      })
    } finally {
      setLoading(false)
    }
  }, [request])

  const triggeredRef = useRef(false)
  useEffect(() => {
    if (!open) {
      triggeredRef.current = false
      return
    }
    if (request && !triggeredRef.current) {
      triggeredRef.current = true
      queueMicrotask(() => {
        setPlan(null)
        void runPlan()
      })
    }
  }, [open, request, runPlan])

  if (!open || !request) return null

  const applyToAgenda = (): void => {
    if (!plan || addedToAgenda) return
    for (const session of plan.schedule) {
      const taskText = `[${request.subjectName}] ${session.intervalLabel}: ${session.topics.join(', ')} (${session.estimatedMinutes} min)`
      updateAgendaDay(session.date, (prev) => {
        const existing = prev.tasks ?? []
        if (existing.some((t) => t.text === taskText)) return prev
        return {
          tasks: [
            ...existing,
            {
              id: crypto.randomUUID(),
              text: taskText,
              done: false
            }
          ]
        }
      })
    }
    setAddedToAgenda(true)
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose()
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="Plan de repaso con repetición espaciada"
        tabIndex={-1}
        className="glass flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden bg-surface-strong shadow-2xl outline-none"
      >
        {/* Cabecera */}
        <header className="flex items-start justify-between gap-3 border-b border-line/70 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-accent-soft text-accent-strong">
                <Sparkles size={15} />
              </span>
              <h2 className="truncate text-base font-bold text-ink sm:text-lg">
                Plan de Repetición Espaciada · {request.subjectName}
              </h2>
              {meta.model && (
                <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium text-muted">
                  {meta.provider === 'groq' ? 'Groq' : 'Gemini'} · {meta.model}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted">
              {request.topics.length} temas analizados ·{' '}
              {request.exams.length > 0
                ? `${request.exams.length} examen(es) próximos`
                : 'Ciclo recomendado de 14 días'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar plan de repaso"
            className="rounded-xl p-1.5 text-muted transition hover:bg-surface hover:text-ink"
          >
            <X size={18} />
          </button>
        </header>

        {/* Cuerpo */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <Loader2 size={32} className="animate-spin text-accent-strong" />
              <div>
                <p className="text-sm font-semibold text-ink">
                  Calculando prioridades y calendario de repetición espaciada…
                </p>
                <p className="mt-1 text-xs text-muted">
                  Analizando temas flojos, vueltas pendientes y fechas de examen.
                </p>
              </div>
            </div>
          ) : error ? (
            <div
              role="alert"
              className="space-y-3 rounded-2xl border border-red-400/40 bg-red-500/10 p-5 text-sm"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={20} className="mt-0.5 shrink-0 text-red-400" />
                <div className="space-y-1.5">
                  <p className="font-semibold text-ink">No se pudo generar el plan</p>
                  <p className="text-xs leading-relaxed text-muted">{error.message}</p>
                </div>
              </div>
              {error.code === 'MISSING_API_KEY' && (
                <div className="rounded-xl border border-line bg-surface-strong p-3 text-xs text-muted">
                  Copia <code className="rounded bg-surface px-1">.env.example</code> a{' '}
                  <code className="rounded bg-surface px-1">.env</code>, añade tu{' '}
                  <code className="rounded bg-surface px-1">GEMINI_API_KEY</code> gratuita de Google
                  AI Studio y reinicia la aplicación.
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void runPlan()}
                  className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-bg transition hover:opacity-90"
                >
                  <RefreshCw size={13} /> Reintentar
                </button>
              </div>
            </div>
          ) : plan ? (
            <div className="space-y-5">
              {/* Resumen estratégico + acción directa a la Agenda */}
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-accent/40 bg-accent-soft/20 p-4">
                <div className="min-w-0 flex-1 space-y-1">
                  {plan.examFocus && (
                    <p className="text-xs font-semibold text-accent-strong">{plan.examFocus}</p>
                  )}
                  {plan.summary && (
                    <p className="text-xs leading-relaxed text-ink">{plan.summary}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void runPlan()}
                    className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted transition hover:border-accent hover:text-ink"
                  >
                    <RefreshCw size={13} /> Recalcular
                  </button>
                  {plan.schedule.length > 0 && (
                    <button
                      type="button"
                      onClick={applyToAgenda}
                      disabled={addedToAgenda}
                      className="flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-bg transition hover:opacity-90 disabled:opacity-70"
                    >
                      {addedToAgenda ? (
                        <>
                          <CalendarCheck2 size={14} /> Añadido a tu Agenda
                        </>
                      ) : (
                        <>
                          <CalendarPlus size={14} /> Añadir plan a mi Agenda
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Prioridades por tema */}
              {plan.priorities.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                    <Flame size={15} className="text-accent-strong" /> Orden de prioridad sugerido
                  </h3>
                  <ul className="space-y-2">
                    {plan.priorities.map((item, idx) => {
                      const style = PRIORITY_STYLE[item.priority]
                      return (
                        <li
                          key={`${item.topicTitle}-${idx}`}
                          className="rounded-xl border border-line bg-surface/75 p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-ink">
                              {item.topicTitle}
                            </span>
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${style.cls}`}
                            >
                              {style.label}
                            </span>
                          </div>
                          {item.reason && <p className="mt-1 text-xs text-muted">{item.reason}</p>}
                          {item.recommendedAction && (
                            <p className="mt-1 text-xs font-medium text-accent-strong">
                              → {item.recommendedAction}
                            </p>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}

              {/* Calendario de repetición espaciada */}
              {plan.schedule.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                    <CalendarCheck2 size={15} className="text-accent-strong" /> Calendario de
                    repetición espaciada
                  </h3>
                  <ol className="space-y-2.5">
                    {plan.schedule.map((s, idx) => (
                      <li
                        key={`${s.date}-${idx}`}
                        className="rounded-xl border border-line bg-surface/75 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-accent-strong">
                              {s.intervalLabel}
                            </span>
                            <span className="text-xs font-semibold text-ink">
                              {formatFullDate(s.date)}
                            </span>
                            {s.dayLabel && (
                              <span className="text-xs text-muted">· {s.dayLabel}</span>
                            )}
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted">
                            <Clock size={12} /> {s.estimatedMinutes} min
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {s.topics.map((t, tIdx) => (
                            <span
                              key={tIdx}
                              className="rounded-full border border-line bg-surface-strong px-2.5 py-0.5 text-[11px] font-medium text-ink"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                        {s.focus && (
                          <p className="mt-2 text-xs leading-relaxed text-muted">{s.focus}</p>
                        )}
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {/* Consejos */}
              {plan.tips.length > 0 && (
                <section className="rounded-2xl border border-line bg-surface/60 p-4">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-accent-strong">
                    <Lightbulb size={14} /> Consejos para retener mejor
                  </h3>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted">
                    {plan.tips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  )
}
