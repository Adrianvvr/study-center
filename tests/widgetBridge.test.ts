// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const preferencesSetMock = vi.fn().mockResolvedValue(undefined)

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    set: (...args: unknown[]) => preferencesSetMock(...args)
  }
}))

import { localDateStr } from '../src/lib/dates'
import {
  WIDGET_DATA_KEY,
  buildWidgetStudyData,
  resetWidgetBridgeCache,
  syncWidgetData
} from '../src/services/widgetBridge'

describe('src/services/widgetBridge', () => {
  beforeEach(() => {
    preferencesSetMock.mockClear()
    resetWidgetBridgeCache()
  })

  it('prioriza el próximo examen pendiente y resume progreso y Pomodoro en marcha', () => {
    const today = localDateStr()
    const data = buildWidgetStudyData({
      today,
      subjects: [
        { id: 's1', name: 'Álgebra', color: '#8b5cf6', progress: 60, createdAt: '2026-01-01' },
        { id: 's2', name: 'Física', color: '#06b6d4', progress: 80, createdAt: '2026-01-01' }
      ],
      reminders: [
        {
          id: 'r1',
          title: 'Entregar práctica',
          date: today,
          isExam: false,
          done: false
        },
        {
          id: 'r2',
          title: 'Parcial Álgebra',
          date: today,
          time: '10:30',
          isExam: true,
          done: false
        }
      ],
      sessions: [
        { id: 'ses1', subjectId: 's1', date: today, minutes: 25, endedAt: '2026-01-01T10:00:00Z' },
        { id: 'ses2', subjectId: 's2', date: today, minutes: 25, endedAt: '2026-01-01T11:00:00Z' }
      ],
      agenda: {
        [today]: {
          text: '',
          tasks: [{ id: 't1', text: 'Repasar tema 3', done: false }]
        }
      },
      pomodoro: {
        phase: 'study',
        running: true,
        remainingSec: 1200,
        totalSec: 1500
      }
    })

    expect(data.nextTaskKind).toBe('exam')
    expect(data.nextTaskTitle).toBe('Parcial Álgebra')
    expect(data.nextTaskSubtitle).toContain('Hoy 10:30')
    expect(data.pendingTasksCount).toBe(3)
    expect(data.upcomingExamsCount).toBe(1)
    expect(data.avgProgress).toBe(70)
    expect(data.todaySessions).toBe(2)
    expect(data.todayMinutes).toBe(50)
    expect(data.pomodoroState).toBe('running')
    expect(data.pomodoroDisplay).toBe('▶ Estudio · 20:00')
  })

  it('usa la agenda de hoy y luego estado vacío cuando no hay exámenes ni recordatorios', () => {
    const today = localDateStr()
    const withAgenda = buildWidgetStudyData({
      today,
      subjects: [],
      reminders: [{ id: 'r1', title: 'Hecho', date: today, isExam: false, done: true }],
      sessions: [],
      agenda: {
        [today]: {
          text: '',
          tasks: [{ id: 't1', text: 'Leer capítulo 4', done: false }]
        }
      },
      pomodoro: { phase: 'short', running: false, remainingSec: 180, totalSec: 300 }
    })

    expect(withAgenda.nextTaskKind).toBe('agenda')
    expect(withAgenda.nextTaskTitle).toBe('Leer capítulo 4')
    expect(withAgenda.pomodoroState).toBe('paused')
    expect(withAgenda.pomodoroDisplay).toBe('⏸ Descanso · 3:00')

    const empty = buildWidgetStudyData({
      today,
      subjects: [],
      reminders: [],
      sessions: [],
      agenda: {},
      pomodoro: { phase: 'study', running: false, remainingSec: 1500, totalSec: 1500 }
    })

    expect(empty.nextTaskKind).toBe('none')
    expect(empty.nextTaskTitle).toBe('Sin tareas pendientes')
    expect(empty.pomodoroState).toBe('idle')
    expect(empty.pomodoroDisplay).toBe('Pomodoro · 25 min')
  })

  it('guarda en Preferences bajo study_center_widget_data y evita escrituras duplicadas', async () => {
    const today = localDateStr()
    const payload = buildWidgetStudyData({
      today,
      subjects: [],
      reminders: [],
      sessions: [],
      agenda: {},
      pomodoro: { phase: 'study', running: false, remainingSec: 1500, totalSec: 1500 }
    })

    await syncWidgetData(payload)
    await syncWidgetData({ ...payload, updatedAt: new Date(Date.now() + 1000).toISOString() })

    expect(preferencesSetMock).toHaveBeenCalledTimes(1)
    expect(preferencesSetMock).toHaveBeenCalledWith({
      key: WIDGET_DATA_KEY,
      value: JSON.stringify(payload)
    })
  })

  it('calcula racha, progreso diario, lista de hasta 3 items y contador extra para el widget Hoy', () => {
    const today = localDateStr()
    const [y, m, d] = today.split('-').map(Number)
    const fmt = (delta: number): string => {
      const dt = new Date(y, m - 1, d + delta)
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
    }
    const yesterday = fmt(-1)
    const twoDaysAgo = fmt(-2)
    const tomorrow = fmt(1)

    const data = buildWidgetStudyData({
      today,
      subjects: [],
      reminders: [
        { id: 'r1', title: 'Examen Cálculo', date: tomorrow, time: '09:00', isExam: true, done: false },
        { id: 'r2', title: 'Subir entrega', date: today, time: '18:00', isExam: false, done: false },
        { id: 'r3', title: 'Revisar apuntes', date: today, isExam: false, done: true }
      ],
      sessions: [
        { id: 's1', subjectId: 'a', date: today, minutes: 25, endedAt: '' },
        { id: 's2', subjectId: 'a', date: yesterday, minutes: 30, endedAt: '' },
        { id: 's3', subjectId: 'a', date: twoDaysAgo, minutes: 20, endedAt: '' }
      ],
      agenda: {
        [today]: {
          text: '',
          tasks: [
            { id: 't1', text: 'Ejercicios tema 2', done: false },
            { id: 't2', text: 'Esquema tema 3', done: false },
            { id: 't3', text: 'Leer resumen', done: true }
          ]
        }
      },
      pomodoro: { phase: 'study', running: false, remainingSec: 1500, totalSec: 1500 }
    })

    expect(data.streakDays).toBe(3)
    expect(data.todayDoneCount).toBe(2)
    expect(data.todayTotalCount).toBe(5)
    expect(data.nextExamTitle).toBe('Examen Cálculo')
    expect(data.nextExamBadge).toBe('Mañ. 09:00')
    expect(data.agendaItems).toHaveLength(3)
    expect(data.agendaItems[0]).toEqual({ title: 'Subir entrega', meta: '18:00', kind: 'reminder' })
    expect(data.agendaItems[1]).toEqual({ title: 'Ejercicios tema 2', meta: 'Hoy', kind: 'agenda' })
    expect(data.agendaItems[2]).toEqual({ title: 'Esquema tema 3', meta: 'Hoy', kind: 'agenda' })
    expect(data.moreItemsCount).toBe(1)
  })
})
