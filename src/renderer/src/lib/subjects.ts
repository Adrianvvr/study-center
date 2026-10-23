import type {
  PracticeAttempt,
  Reminder,
  Stage,
  StageKind,
  Subject,
  TopicStatus
} from '../../../shared/types'
import { daysLeft } from './dates'

/** Rellena los campos nuevos en asignaturas guardadas con versiones anteriores. */
export function normalizeSubject(s: Subject): Required<Subject> {
  return {
    ...s,
    progress: s.progress ?? 0,
    topics: s.topics ?? [],
    stages: s.stages ?? [],
    practice: s.practice ?? []
  }
}

export type FullSubject = Required<Subject>

/** Peso de cada estado en el progreso. "En curso" cuenta la mitad. */
const WEIGHT: Record<TopicStatus, number> = { todo: 0, doing: 0.5, done: 1 }

export const TOPIC_STATUS: Record<TopicStatus, { label: string; next: TopicStatus }> = {
  todo: { label: 'Pendiente', next: 'doing' },
  doing: { label: 'En curso', next: 'done' },
  done: { label: 'Estudiado', next: 'todo' }
}

/** Progreso 0-100: automático si hay temario, manual si no. */
export function subjectProgress(s: FullSubject): number {
  if (s.topics.length === 0) return s.progress
  const sum = s.topics.reduce((a, t) => a + WEIGHT[t.status], 0)
  return Math.round((sum / s.topics.length) * 100)
}

export function topicCounts(s: FullSubject): { done: number; doing: number; total: number } {
  return {
    done: s.topics.filter((t) => t.status === 'done').length,
    doing: s.topics.filter((t) => t.status === 'doing').length,
    total: s.topics.length
  }
}

export const STAGE_KINDS: Record<StageKind, { label: string; emoji: string }> = {
  study: { label: 'Estudio', emoji: '📖' },
  review: { label: 'Repaso', emoji: '🔁' },
  exams: { label: 'Exámenes', emoji: '📝' }
}

/** Etapa en la que está ahora: la primera sin completar. */
export function currentStage(stages: Stage[]): Stage | undefined {
  return stages.find((st) => !st.done)
}

/** Exámenes reales de una asignatura (recordatorios marcados como examen). */
export function subjectExams(reminders: Reminder[], subjectId: string): Reminder[] {
  return reminders
    .filter((r) => r.isExam && r.subjectId === subjectId)
    .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))
}

/** Próximo examen pendiente (hoy o futuro). */
export function nextExam(reminders: Reminder[], subjectId?: string): Reminder | undefined {
  return reminders
    .filter(
      (r) =>
        r.isExam &&
        !r.done &&
        (subjectId === undefined || r.subjectId === subjectId) &&
        (daysLeft(r.date) ?? -1) >= 0
    )
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))[0]
}

/** Porcentaje de una práctica (null si no tiene nota). */
export const pct = (p: PracticeAttempt): number | null =>
  p.score === null || !p.max ? null : Math.round((p.score / p.max) * 100)

export function practiceStats(list: PracticeAttempt[]): {
  count: number
  avg: number | null
  best: number | null
  last: number | null
} {
  const scored = list.map(pct).filter((x): x is number => x !== null)
  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date))
  const lastScored = [...sorted].reverse().find((p) => pct(p) !== null)
  return {
    count: list.length,
    avg: scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null,
    best: scored.length ? Math.max(...scored) : null,
    last: lastScored ? pct(lastScored) : null
  }
}

/** Formatea nota sin decimales innecesarios: 7.5 → "7,5" */
export const fmtScore = (n: number): string =>
  n.toLocaleString('es-ES', { maximumFractionDigits: 2 })
