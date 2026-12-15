import type {
  PracticeAttempt,
  QuickNote,
  Reminder,
  Stage,
  StageKind,
  Subject,
  Topic,
  TopicPhases,
  TopicStatus
} from '../shared/types'
import { daysLeft } from './dates'
import { isExamReminder } from './exams'

export interface NormalizedTopic extends Topic {
  phases: TopicPhases
}

/** Convierte y asegura que un tema tenga sus fases de estudio (Leído, Resumen, Repasado). */
export function normalizeTopic(t: Topic): NormalizedTopic {
  if (t.phases) {
    return {
      ...t,
      phases: {
        read: Boolean(t.phases.read),
        summary: Boolean(t.phases.summary),
        reviewed: Boolean(t.phases.reviewed)
      }
    }
  }

  // Migración retrocompatible para temas antiguos que solo tenían status
  if (t.status === 'done') {
    return {
      ...t,
      phases: { read: true, summary: true, reviewed: true }
    }
  }
  if (t.status === 'doing') {
    return {
      ...t,
      phases: { read: true, summary: false, reviewed: false }
    }
  }
  return {
    ...t,
    phases: { read: false, summary: false, reviewed: false }
  }
}

/** Devuelve cuántas fases de estudio (0 a 3) tiene completadas un tema sin clonar objetos. */
export function topicCompletedPhases(t: Topic): number {
  if (t.phases) {
    return (t.phases.read ? 1 : 0) + (t.phases.summary ? 1 : 0) + (t.phases.reviewed ? 1 : 0)
  }
  if (t.status === 'done') return 3
  if (t.status === 'doing') return 1
  return 0
}

export interface FullSubject extends Subject {
  progress: number
  topics: NormalizedTopic[]
  stages: Stage[]
  practice: PracticeAttempt[]
  quickNotes: QuickNote[]
  targetVueltas: number
}

/**
 * Progreso de un tema medido en «unidades de vuelta» (de 0 a `targetVueltas`):
 * - Si ya alcanzó el objetivo (`rev >= target`), vale `target` (100%).
 * - Si lleva alguna vuelta (`0 < rev < target`), Resumen y Repasado suman un avance
 *   extra razonable (+0.25 cada uno) sobre las vueltas realizadas.
 * - Con 0 vueltas (`rev === 0`), las 3 fases reparten el progreso inicial (0, 1/3, 2/3, 1).
 */
export function topicCompletedUnits(t: Topic, targetVueltas: number): number {
  const target = Math.max(1, targetVueltas)
  const rev = t.reviews ?? 0
  if (rev >= target) return target

  const read = t.phases ? Boolean(t.phases.read) : t.status === 'done' || t.status === 'doing'
  const summary = t.phases ? Boolean(t.phases.summary) : t.status === 'done'
  const reviewed = t.phases ? Boolean(t.phases.reviewed) : t.status === 'done'

  if (rev > 0) {
    const bonus = (summary ? 0.25 : 0) + (reviewed ? 0.25 : 0)
    return Math.min(target, rev + bonus)
  }
  const phasesCount = (read ? 1 : 0) + (summary ? 1 : 0) + (reviewed ? 1 : 0)
  if (phasesCount === 3) return 1
  if (phasesCount > 0) return phasesCount / 3
  return 0
}

/** Progreso 0-100: calculado automáticamente en base al objetivo de vueltas, vueltas completadas y fases. */
export function subjectProgress(s: Pick<Subject, 'topics' | 'progress' | 'targetVueltas'>): number {
  const topics = s.topics ?? []
  if (topics.length === 0) return s.progress ?? 0
  const target = Math.max(1, s.targetVueltas ?? 1)
  const totalTargetVueltas = topics.length * target
  if (totalTargetVueltas === 0) return 0

  let completedVueltas = 0
  for (const t of topics) {
    completedVueltas += topicCompletedUnits(t, target)
  }

  return Math.min(100, Math.round((completedVueltas / totalTargetVueltas) * 100))
}

/** Rellena los campos nuevos en asignaturas guardadas con versiones anteriores y calcula progreso automático. */
export function normalizeSubject(s: Subject): FullSubject {
  const topics = (s.topics ?? []).map(normalizeTopic)
  const norm: FullSubject = {
    ...s,
    topics,
    stages: s.stages ?? [],
    practice: s.practice ?? [],
    quickNotes: s.quickNotes ?? [],
    targetVueltas: Math.max(1, s.targetVueltas ?? 1),
    progress: s.progress ?? 0
  }
  norm.progress = subjectProgress(norm)
  return norm
}

export const TOPIC_STATUS: Record<TopicStatus, { label: string; next: TopicStatus }> = {
  todo: { label: 'Pendiente', next: 'doing' },
  doing: { label: 'En curso', next: 'done' },
  done: { label: 'Estudiado', next: 'todo' }
}

export function topicCounts(s: FullSubject): {
  total: number
  completed: number
  inProgress: number
  pending: number
  readCount: number
  summaryCount: number
  reviewedCount: number
  completedPhases: number
  totalPhases: number
  totalReviews: number
  targetVueltas: number
  totalTargetVueltas: number
  completedVueltas: number
  vueltasProgressPct: number
} {
  const total = s.topics.length
  const target = Math.max(1, s.targetVueltas ?? 1)
  let completed = 0
  let inProgress = 0
  let readCount = 0
  let summaryCount = 0
  let reviewedCount = 0
  let completedPhases = 0
  let totalReviews = 0
  let completedVueltas = 0

  for (const t of s.topics) {
    const c = topicCompletedPhases(t)
    const rev = t.reviews ?? 0
    completedPhases += c
    if (t.phases.read) readCount++
    if (t.phases.summary) summaryCount++
    if (t.phases.reviewed) reviewedCount++
    totalReviews += rev

    completedVueltas += topicCompletedUnits(t, target)

    if (rev >= target || (target === 1 && c === 3)) {
      completed++
    } else if (rev > 0 || c > 0) {
      inProgress++
    }
  }

  const totalTargetVueltas = total * target
  const vueltasProgressPct =
    totalTargetVueltas > 0
      ? Math.min(100, Math.round((completedVueltas / totalTargetVueltas) * 100))
      : 0

  return {
    total,
    completed,
    inProgress,
    pending: Math.max(0, total - completed - inProgress),
    readCount,
    summaryCount,
    reviewedCount,
    completedPhases,
    totalPhases: total * 3,
    totalReviews,
    targetVueltas: target,
    totalTargetVueltas,
    completedVueltas: Math.round(completedVueltas * 10) / 10,
    vueltasProgressPct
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
    .filter((r) => isExamReminder(r) && r.subjectId === subjectId)
    .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))
}

/** Próximo examen pendiente (hoy o futuro). */
export function nextExam(reminders: Reminder[], subjectId?: string): Reminder | undefined {
  let best: Reminder | undefined
  let bestDate = ''
  for (const r of reminders) {
    if (r.done || !isExamReminder(r)) continue
    if (subjectId !== undefined && r.subjectId !== subjectId) continue
    const d = daysLeft(r.date)
    if (d === null || d < 0) continue
    const rDate = r.date ?? ''
    if (!best || rDate.localeCompare(bestDate) < 0) {
      best = r
      bestDate = rDate
    }
  }
  return best
}

const SCORE_FMT = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 })

/** Porcentaje de una práctica (null si no tiene nota). */
export const pct = (p: PracticeAttempt): number | null =>
  p.score === null || !p.max ? null : Math.round((p.score / p.max) * 100)

/** Ordena simulacros del más reciente al más antiguo respetando el orden de inserción en el mismo día. */
export function sortPracticeAttempts(list: PracticeAttempt[]): PracticeAttempt[] {
  return list
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const cmp = b.item.date.localeCompare(a.item.date)
      return cmp !== 0 ? cmp : a.idx - b.idx
    })
    .map((x) => x.item)
}

export function practiceStats(list: PracticeAttempt[]): {
  count: number
  avg: number | null
  best: number | null
  last: number | null
} {
  let sum = 0
  let scoredCount = 0
  let best: number | null = null
  for (const p of list) {
    const val = pct(p)
    if (val !== null) {
      sum += val
      scoredCount++
      if (best === null || val > best) best = val
    }
  }
  const newestFirst = sortPracticeAttempts(list)
  const lastScored = newestFirst.find((p) => pct(p) !== null)
  return {
    count: list.length,
    avg: scoredCount ? Math.round(sum / scoredCount) : null,
    best,
    last: lastScored ? pct(lastScored) : null
  }
}

/** Formatea nota sin decimales innecesarios: 7.5 → "7,5" */
export const fmtScore = (n: number): string => SCORE_FMT.format(n)
