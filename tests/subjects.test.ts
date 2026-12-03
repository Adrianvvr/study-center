import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  currentStage,
  nextExam,
  normalizeSubject,
  normalizeTopic,
  pct,
  practiceStats,
  sortPracticeAttempts,
  subjectExams,
  subjectProgress,
  topicCompletedPhases,
  topicCompletedUnits,
  topicCounts
} from '../src/lib/subjects'
import type { PracticeAttempt, Reminder, Subject } from '../src/shared/types'

describe('src/lib/subjects', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 10, 12))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('normaliza temas modernos y migra status antiguos', () => {
    expect(normalizeTopic({ id: '1', title: 'T1', status: 'done' }).phases).toEqual({
      read: true,
      summary: true,
      reviewed: true
    })
    expect(normalizeTopic({ id: '2', title: 'T2', status: 'doing' }).phases).toEqual({
      read: true,
      summary: false,
      reviewed: false
    })
    expect(normalizeTopic({ id: '3', title: 'T3' }).phases).toEqual({
      read: false,
      summary: false,
      reviewed: false
    })
    expect(
      topicCompletedPhases({
        id: '4',
        title: 'T4',
        phases: { read: true, summary: true, reviewed: false }
      })
    ).toBe(2)
  })

  it('calcula unidades completadas y progreso por vueltas/fases', () => {
    expect(
      topicCompletedUnits(
        { id: '1', title: 'T1', phases: { read: true, summary: false, reviewed: false } },
        1
      )
    ).toBeCloseTo(1 / 3)
    expect(
      topicCompletedUnits(
        {
          id: '2',
          title: 'T2',
          reviews: 1,
          phases: { read: true, summary: true, reviewed: false }
        },
        2
      )
    ).toBe(1.25)
    expect(topicCompletedUnits({ id: '3', title: 'T3', reviews: 3 }, 2)).toBe(2)

    expect(subjectProgress({ topics: [], progress: 42 })).toBe(42)
    expect(
      subjectProgress({
        progress: 0,
        targetVueltas: 1,
        topics: [
          { id: '1', title: 'T1', phases: { read: true, summary: true, reviewed: true } },
          { id: '2', title: 'T2', phases: { read: false, summary: false, reviewed: false } }
        ]
      })
    ).toBe(50)
  })

  it('normaliza asignatura y calcula topicCounts', () => {
    const raw: Subject = {
      id: 'sub-1',
      name: 'Álgebra',
      color: '#fff',
      progress: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      targetVueltas: 2,
      topics: [
        {
          id: 't1',
          title: 'T1',
          reviews: 2,
          phases: { read: true, summary: true, reviewed: true }
        },
        {
          id: 't2',
          title: 'T2',
          reviews: 1,
          phases: { read: true, summary: false, reviewed: false }
        },
        { id: 't3', title: 'T3' }
      ]
    }
    const norm = normalizeSubject(raw)
    expect(norm.progress).toBe(50)
    const counts = topicCounts(norm)
    expect(counts.total).toBe(3)
    expect(counts.completed).toBe(1)
    expect(counts.inProgress).toBe(1)
    expect(counts.pending).toBe(1)
    expect(counts.vueltasProgressPct).toBe(50)
  })

  it('obtiene etapa actual, exámenes y estadísticas de práctica', () => {
    expect(
      currentStage([
        { id: 's1', name: 'Estudio', kind: 'study', start: null, end: null, done: true },
        { id: 's2', name: 'Repaso', kind: 'review', start: null, end: null, done: false }
      ])?.id
    ).toBe('s2')

    const reminders: Reminder[] = [
      {
        id: 'r1',
        title: 'Examen parcial',
        date: '2026-01-15',
        isExam: true,
        done: false,
        subjectId: 'sub-1'
      },
      {
        id: 'r2',
        title: 'Examen pasado',
        date: '2026-01-05',
        isExam: true,
        done: false,
        subjectId: 'sub-1'
      },
      {
        id: 'r3',
        title: 'Otro examen',
        date: '2026-01-12',
        isExam: true,
        done: false,
        subjectId: 'sub-2'
      }
    ]
    expect(subjectExams(reminders, 'sub-1').map((r) => r.id)).toEqual(['r2', 'r1'])
    expect(nextExam(reminders, 'sub-1')?.id).toBe('r1')
    expect(nextExam(reminders)?.id).toBe('r3')

    const attempts: PracticeAttempt[] = [
      { id: 'p1', examId: null, date: '2026-01-08', score: 6, max: 10 },
      { id: 'p2', examId: null, date: '2026-01-09', score: null, max: 10 },
      { id: 'p3', examId: null, date: '2026-01-09', score: 9, max: 10 }
    ]
    expect(pct(attempts[0])).toBe(60)
    expect(pct(attempts[1])).toBeNull()
    expect(sortPracticeAttempts(attempts).map((a) => a.id)).toEqual(['p2', 'p3', 'p1'])
    expect(practiceStats(attempts)).toEqual({
      count: 3,
      avg: 75,
      best: 90,
      last: 90
    })
  })
})
