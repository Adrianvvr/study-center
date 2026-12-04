import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addDays,
  daysLabel,
  daysLeft,
  formatLongDate,
  formatMinutes,
  lastDays,
  localDateStr,
  remainingDaysText
} from '../src/lib/dates'

describe('src/lib/dates', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 10, 12))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('calcula daysLeft respecto a hoy local', () => {
    expect(daysLeft(null)).toBeNull()
    expect(daysLeft('2026-01-10')).toBe(0)
    expect(daysLeft('2026-01-11')).toBe(1)
    expect(daysLeft('2026-01-08')).toBe(-2)
  })

  it('formatea etiquetas de días y texto restante', () => {
    expect(daysLabel(0)).toBe('hoy')
    expect(daysLabel(1)).toBe('mañana')
    expect(daysLabel(4)).toBe('en 4 días')
    expect(daysLabel(-3)).toBe('hace 3 d')

    expect(remainingDaysText(null)).toBe('')
    expect(remainingDaysText(0)).toBe('hoy')
    expect(remainingDaysText(1)).toBe('mañana (1 día)')
    expect(remainingDaysText(5)).toBe('en 5 días')
    expect(remainingDaysText(-1)).toBe('hace 1 día (vencido)')
    expect(remainingDaysText(-2)).toBe('hace 2 días (vencido)')
  })

  it('calcula localDateStr, lastDays y addDays', () => {
    expect(localDateStr()).toBe('2026-01-10')
    expect(lastDays(3)).toEqual(['2026-01-08', '2026-01-09', '2026-01-10'])
    expect(addDays(5)).toBe('2026-01-15')
    expect(addDays(2, '2026-01-30')).toBe('2026-02-01')
  })

  it('formatea minutos correctamente', () => {
    expect(formatMinutes(45)).toBe('45 min')
    expect(formatMinutes(120)).toBe('2 h')
    expect(formatMinutes(95)).toBe('1 h 35 min')
  })

  it('formatea fechas largas en español sin capitalizar preposiciones', () => {
    expect(formatLongDate('2026-12-04')).toMatch(/^Viernes, 4 de diciembre$/i)
    expect(formatLongDate('2026-12-04').includes(' De ')).toBe(false)
  })
})
