import { describe, expect, it } from 'vitest'
import {
  buildMonthGrid,
  buildWeekCells,
  detectUnlinkedExamLine,
  postponeTargetIso,
  sortDayReminders,
  stepIso
} from '../src/components/agenda/agendaUtils'
import type { Reminder } from '../src/shared/types'

describe('src/components/agenda/agendaUtils', () => {
  it('construye cuadrícula mensual lunes-domingo y marca hoy correctamente', () => {
    const cells = buildMonthGrid(2026, 11, '2026-12-15') // Diciembre 2026
    expect(cells.length % 7).toBe(0)
    expect(cells[0].weekdayIdx).toBe(0) // Empieza en lunes
    expect(cells[cells.length - 1].weekdayIdx).toBe(6) // Acaba en domingo
    const today = cells.find((c) => c.iso === '2026-12-15')
    expect(today?.isToday).toBe(true)
    expect(today?.inMonth).toBe(true)
  })

  it('construye la semana de 7 días (lunes a domingo) alrededor de una fecha', () => {
    const week = buildWeekCells('2026-12-15', 11, '2026-12-15') // Martes 15 dic 2026
    expect(week).toHaveLength(7)
    expect(week[0].iso).toBe('2026-12-14') // Lunes
    expect(week[6].iso).toBe('2026-12-20') // Domingo
  })

  it('calcula correctamente stepIso y postponeTargetIso', () => {
    expect(stepIso('2026-12-31', 1)).toBe('2027-01-01')
    expect(stepIso('2026-03-01', -1)).toBe('2026-02-28')

    expect(postponeTargetIso('2026-12-10', '2026-12-15')).toEqual({
      targetIso: '2026-12-15',
      label: 'Mover a hoy'
    })
    expect(postponeTargetIso('2026-12-15', '2026-12-15')).toEqual({
      targetIso: '2026-12-16',
      label: 'Posponer a mañana'
    })
    expect(postponeTargetIso('2026-12-18', '2026-12-15')).toEqual({
      targetIso: '2026-12-19',
      label: 'Mover al día siguiente'
    })
  })

  it('detecta menciones a exámenes no vinculadas y evita duplicados', () => {
    const existing: Reminder[] = [
      { id: '1', title: 'Parcial de Anatomía', date: '2026-12-15', isExam: true, done: false }
    ]
    expect(detectUnlinkedExamLine('- Parcial de Anatomía', existing)).toBeNull()
    expect(detectUnlinkedExamLine('Repasar tema 2\n- Examen final de Cálculo', existing)).toBe(
      'Examen final de Cálculo'
    )
    expect(detectUnlinkedExamLine('Estudiar apuntes normales', existing)).toBeNull()
  })

  it('ordena recordatorios poniendo pendientes y exámenes primero por hora', () => {
    const list: Reminder[] = [
      { id: 'done', title: 'Hecho', date: '2026-12-15', time: '08:00', isExam: true, done: true },
      { id: 'rem', title: 'Entrega', date: '2026-12-15', time: '09:00', isExam: false, done: false },
      { id: 'ex2', title: 'Examen 2', date: '2026-12-15', time: '12:00', isExam: true, done: false },
      { id: 'ex1', title: 'Examen 1', date: '2026-12-15', time: '10:00', isExam: true, done: false }
    ]
    expect(sortDayReminders([...list]).map((r) => r.id)).toEqual(['ex1', 'ex2', 'rem', 'done'])
  })
})
