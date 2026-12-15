import {
  BookOpen,
  FileText,
  ListChecks,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  StickyNote,
  X
} from 'lucide-react'
import type { TopicPhases } from '../../../shared/types'
import type { FullSubject } from '../../../lib/subjects'
import { topicCompletedUnits } from '../../../lib/subjects'
import { useDataActions } from '../../../context/DataContext'
import { usePomodoro, useRemaining } from '../../../context/PomodoroContext'
import SubjectNotes from '../SubjectNotes'

export type CompanionTab = 'notes' | 'topics'

/** Panel lateral junto al visor PDF: toma apuntes o marca el temario sin salir del documento. */
export function StudyCompanion({
  subject,
  tab,
  onTab,
  onClose
}: {
  subject: FullSubject
  tab: CompanionTab
  onTab: (t: CompanionTab) => void
  onClose: () => void
}): React.JSX.Element {
  return (
    <section
      aria-label="Panel de estudio: apuntes y temario"
      className="absolute inset-0 z-30 flex h-full w-full flex-col bg-bg/98 backdrop-blur-md md:static md:z-auto md:w-80 md:shrink-0 md:border-l md:border-line/60 md:bg-surface-strong/60 md:backdrop-blur-none xl:w-96"
    >
      <header className="flex items-center gap-1 border-b border-line/60 p-2">
        <div role="tablist" className="flex flex-1 gap-1 rounded-xl bg-accent-soft p-0.5">
          {(
            [
              { id: 'notes', label: 'Apuntes', icon: <StickyNote size={13} /> },
              { id: 'topics', label: 'Temario', icon: <ListChecks size={13} /> }
            ] as { id: CompanionTab; label: string; icon: React.ReactNode }[]
          ).map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => onTab(t.id)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium transition ${
                tab === t.id ? 'bg-accent text-bg shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar panel"
          className="rounded-lg p-1.5 text-muted transition hover:bg-accent-soft hover:text-ink"
        >
          <X size={15} />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {tab === 'notes' ? (
          <SubjectNotes subjectId={subject.id} />
        ) : (
          <CompanionTopics subject={subject} />
        )}
      </div>
    </section>
  )
}

function CompanionTopics({ subject }: { subject: FullSubject }): React.JSX.Element {
  const { updateSubject } = useDataActions()
  const target = Math.max(1, subject.targetVueltas)

  const patch = (
    id: string,
    fn: (t: FullSubject['topics'][number]) => FullSubject['topics'][number]
  ): void =>
    updateSubject(subject.id, (s) => ({ topics: s.topics.map((t) => (t.id === id ? fn(t) : t)) }))

  const togglePhase = (id: string, phase: keyof TopicPhases): void =>
    patch(id, (t) => ({ ...t, phases: { ...t.phases, [phase]: !t.phases[phase] } }))

  const stepReviews = (id: string, delta: number): void =>
    patch(id, (t) => {
      const prev = t.reviews ?? 0
      const next = Math.max(0, prev + delta)
      return {
        ...t,
        reviews: next,
        phases: prev === 0 && next > 0 ? { ...t.phases, read: true } : t.phases,
        status: next >= target ? 'done' : next > 0 ? 'doing' : t.status
      }
    })

  if (subject.topics.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
        Aún no hay temas. Añádelos en la pestaña «Temario» de la asignatura.
      </p>
    )
  }

  const phaseBtn = (
    checked: boolean,
    label: string,
    icon: React.ReactNode,
    onClick: () => void
  ): React.JSX.Element => (
    <button
      type="button"
      aria-pressed={checked}
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`flex h-6 w-6 items-center justify-center rounded-md transition ${
        checked
          ? 'bg-accent text-bg'
          : 'border border-line bg-surface text-muted hover:border-accent hover:text-ink'
      }`}
    >
      {icon}
    </button>
  )

  return (
    <ul className="space-y-1.5">
      {subject.topics.map((t, i) => {
        const pct = Math.min(100, Math.round((topicCompletedUnits(t, target) / target) * 100))
        const rev = t.reviews ?? 0
        return (
          <li key={t.id} className="rounded-xl border border-line/70 bg-surface-strong/70 p-2.5">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-accent-soft text-[10px] font-semibold text-accent-strong">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs font-medium" title={t.title}>
                {t.title}
              </span>
              <span className="text-[10px] font-semibold text-muted tabular-nums">{pct}%</span>
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line/50">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${pct}%`, backgroundColor: subject.color }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex gap-1">
                {phaseBtn(t.phases.read, 'Leído', <BookOpen size={12} />, () =>
                  togglePhase(t.id, 'read')
                )}
                {phaseBtn(t.phases.summary, 'Resumen / Apuntes', <FileText size={12} />, () =>
                  togglePhase(t.id, 'summary')
                )}
                {phaseBtn(t.phases.reviewed, 'Repasado', <RefreshCw size={12} />, () =>
                  togglePhase(t.id, 'reviewed')
                )}
              </div>
              <div className="flex items-center gap-1 text-[11px] text-muted">
                <span>Vueltas</span>
                <button
                  type="button"
                  onClick={() => stepReviews(t.id, -1)}
                  disabled={rev <= 0}
                  aria-label="Restar vuelta"
                  className="rounded p-0.5 hover:bg-accent-soft disabled:opacity-30"
                >
                  <Minus size={11} />
                </button>
                <strong className="min-w-7 text-center text-ink">
                  {rev}/{target}
                </strong>
                <button
                  type="button"
                  onClick={() => stepReviews(t.id, 1)}
                  aria-label="Sumar vuelta"
                  className="rounded p-0.5 hover:bg-accent-soft"
                >
                  <Plus size={11} />
                </button>
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** Mini reloj Pomodoro en el raíl del visor PDF: siempre a la vista y abre el panel completo sin salir del documento. */
export function RailPomodoro(): React.JSX.Element {
  const { running, start, pause, phase, total, panelOpen, togglePanel } = usePomodoro()
  const remaining = useRemaining()
  const activeOrPaused = running || remaining < total - 0.5
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
  const ss = String(Math.floor(remaining % 60)).padStart(2, '0')
  const phaseLabel = phase === 'study' ? 'Estudio' : 'Descanso'

  return (
    <div
      className={`flex w-full flex-col items-center gap-1 rounded-xl border p-1 transition ${
        panelOpen
          ? 'border-accent bg-accent-soft/90 ring-1 ring-accent/60'
          : running
            ? 'border-accent/60 bg-accent-soft/80'
            : activeOrPaused
              ? 'border-line bg-surface-strong/80'
              : 'border-line/60 bg-surface/60'
      }`}
    >
      <button
        type="button"
        onClick={togglePanel}
        aria-expanded={panelOpen}
        aria-label={`Abrir panel de Pomodoro. ${phaseLabel} ${mm}:${ss}`}
        title={`${phaseLabel} ${mm}:${ss} · clic para abrir controles Pomodoro sin salir del PDF (Ctrl+Mayús+P)`}
        className="flex w-full flex-col items-center gap-0.5 rounded-md py-1 text-[9px] font-bold text-ink tabular-nums transition hover:bg-accent-soft"
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${running ? 'animate-pulse bg-accent' : 'bg-muted/70'}`}
        />
        <span>
          {mm}:{ss}
        </span>
      </button>
      <button
        type="button"
        onClick={running ? pause : start}
        title={running ? 'Pausar Pomodoro (Espacio)' : 'Iniciar Pomodoro (Espacio)'}
        aria-label={running ? 'Pausar Pomodoro' : 'Iniciar Pomodoro'}
        className={`flex h-6 w-6 items-center justify-center rounded-md transition ${
          running
            ? 'bg-accent text-bg shadow-2xs'
            : 'bg-accent-soft text-accent-strong hover:bg-accent hover:text-bg'
        }`}
      >
        {running ? <Pause size={11} /> : <Play size={11} />}
      </button>
    </div>
  )
}
