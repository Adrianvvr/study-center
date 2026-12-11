import { useMemo } from 'react'
import {
  BookOpen,
  FileText,
  ListChecks,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  StickyNote,
  X
} from 'lucide-react'
import type { PdfDocMeta, TopicPhases } from '../../../shared/types'
import type { FullSubject } from '../../../lib/subjects'
import { topicCompletedUnits } from '../../../lib/subjects'
import { getDocData } from '../../../lib/pdfStore'
import { useData } from '../../../context/DataContext'
import { usePomodoro, useRemaining } from '../../../context/PomodoroContext'
import SubjectNotes from '../SubjectNotes'
import AiAssistantPanel, { type AiContextSource } from '../../ai/AiAssistantPanel'

export type CompanionTab = 'notes' | 'topics' | 'ai'

/** Panel lateral junto al visor PDF: apuntes, temario o consultas rápidas con IA sin salir del documento. */
export function StudyCompanion({
  subject,
  activeDoc = null,
  tab,
  onTab,
  onClose
}: {
  subject: FullSubject
  activeDoc?: PdfDocMeta | null
  tab: CompanionTab
  onTab: (t: CompanionTab) => void
  onClose: () => void
}): React.JSX.Element {
  const { notes } = useData()

  const aiSource = useMemo<AiContextSource>(() => {
    if (activeDoc) {
      return {
        sourceType: 'pdf',
        sourceId: activeDoc.id,
        sourceTitle: activeDoc.name.replace(/\.pdf$/i, ''),
        subjectId: subject.id,
        subjectName: subject.name,
        pdfPath: activeDoc.path,
        loadPdfBytes: activeDoc.path ? undefined : () => getDocData(activeDoc)
      }
    }
    return {
      sourceType: 'subject',
      sourceId: subject.id,
      sourceTitle: `Apuntes de ${subject.name}`,
      subjectId: subject.id,
      subjectName: subject.name,
      getText: () => {
        const subjectNotes = notes.filter((n) => n.subjectId === subject.id)
        const notesBlock = subjectNotes
          .map((n) => `${n.title ? `## ${n.title}\n` : ''}${n.content}`)
          .join('\n\n')
        const topicsBlock =
          subject.topics.length > 0
            ? `Temario de la asignatura:\n${subject.topics.map((t, i) => `${i + 1}. ${t.title}`).join('\n')}`
            : ''
        return [topicsBlock, notesBlock].filter(Boolean).join('\n\n')
      }
    }
  }, [activeDoc, subject, notes])

  return (
    <section
      aria-label="Panel de estudio: apuntes, temario y asistente IA"
      className="flex h-full w-80 shrink-0 flex-col border-l border-line/60 bg-surface-strong/60 xl:w-96"
    >
      <header className="flex items-center gap-1 border-b border-line/60 p-2">
        <div role="tablist" className="flex flex-1 gap-1 rounded-xl bg-accent-soft p-0.5">
          {(
            [
              { id: 'notes', label: 'Apuntes', icon: <StickyNote size={13} /> },
              { id: 'topics', label: 'Temario', icon: <ListChecks size={13} /> },
              { id: 'ai', label: 'IA', icon: <Sparkles size={13} /> }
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
      {tab === 'ai' ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <AiAssistantPanel source={aiSource} />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {tab === 'notes' ? (
            <SubjectNotes subjectId={subject.id} />
          ) : (
            <CompanionTopics subject={subject} />
          )}
        </div>
      )}
    </section>
  )
}

function CompanionTopics({ subject }: { subject: FullSubject }): React.JSX.Element {
  const { updateSubject } = useData()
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

/** Mini reloj Pomodoro en el raíl: el tiempo siempre a la vista, incluso en pantalla completa. */
export function RailPomodoro(): React.JSX.Element {
  const { running, start, pause, phase } = usePomodoro()
  const remaining = useRemaining()
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
  const ss = String(Math.floor(remaining % 60)).padStart(2, '0')
  return (
    <button
      type="button"
      onClick={running ? pause : start}
      title={`${phase === 'study' ? 'Estudio' : 'Descanso'} ${mm}:${ss} · ${running ? 'pausar' : 'iniciar'}`}
      aria-label={`Pomodoro ${mm}:${ss}. ${running ? 'Pausar' : 'Iniciar'}`}
      className={`flex w-full flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-semibold tabular-nums transition ${
        running
          ? 'bg-accent text-bg'
          : 'bg-accent-soft text-accent-strong hover:bg-accent hover:text-bg'
      }`}
    >
      {running ? <Pause size={12} /> : <Play size={12} />}
      {mm}:{ss}
    </button>
  )
}
