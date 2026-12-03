import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isExamReminder, upcomingExams, urgencyOf } from '../src/lib/exams'
import type { Reminder } from '../src/shared/types'

describe('src/lib/exams', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 10, 12))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('detecta recordatorios de examen por bandera o palabras clave', () => {
    expect(
      isExamReminder({ id: '1', title: 'Entrega práctica', date: null, isExam: true, done: false })
    ).toBe(true)
    expect(
      isExamReminder({
        id: '2',
        title: 'Parcial de Física',
        date: null,
        isExam: false,
        done: false
      })
    ).toBe(true)
    expect(
      isExamReminder({
        id: '3',
        title: 'Convocatoria junio',
        date: null,
        isExam: false,
        done: false
      })
    ).toBe(true)
    expect(
      isExamReminder({ id: '4', title: 'Comprar folios', date: null, isExam: false, done: false })
    ).toBe(false)
  })

  it('filtra y ordena upcomingExams dentro del rango', () => {
    const list: Reminder[] = [
      { id: 'past', title: 'Examen ayer', date: '2026-01-09', isExam: true, done: false },
      { id: 'done', title: 'Examen hecho', date: '2026-01-11', isExam: true, done: true },
      { id: 'far', title: 'Examen lejano', date: '2026-01-25', isExam: true, done: false },
      { id: 'soon', title: 'Parcial 1', date: '2026-01-13', isExam: false, done: false },
      { id: 'today', title: 'Examen hoy', date: '2026-01-10', isExam: true, done: false }
    ]

    const res = upcomingExams(list, 7)
    expect(res.map((x) => [x.reminder.id, x.days])).toEqual([
      ['today', 0],
      ['soon', 3]
    ])
  })

  it('clasifica la urgencia según los días restantes', () => {
    expect(urgencyOf(0)).toBe('critical')
    expect(urgencyOf(1)).toBe('critical')
    expect(urgencyOf(2)).toBe('soon')
    expect(urgencyOf(7)).toBe('soon')
    expect(urgencyOf(8)).toBe('normal')
  })
})
