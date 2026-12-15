import type { AgendaTask, Reminder } from '../../shared/types'
import { isExamReminder } from '../../lib/exams'

export type ViewMode = 'month' | 'week' | 'list'

export const WEEKDAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const

export const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre'
] as const

export interface DayCell {
  iso: string
  day: number
  month: number
  year: number
  weekdayIdx: number // 0 = Lun .. 6 = Dom
  inMonth: boolean
  isToday: boolean
  isWeekend: boolean
}

export const EMPTY_REMINDERS: Reminder[] = []
export const EMPTY_TASKS: AgendaTask[] = []

const EXAM_LINE_RE = /\b(examen|ex[aá]menes|parcial|convocatoria)\b/i
const BULLET_PREFIX_RE = /^[-*•]\s*/

export const DND_REMINDER_MIME = 'text/study-reminder-id'
export const DND_TASK_MIME = 'text/study-agenda-task'

export type AgendaDropPayload =
  | { kind: 'reminder'; reminderId: string }
  | { kind: 'task'; fromIso: string; taskId: string }
  | null

export function setReminderDrag(e: React.DragEvent, reminderId: string): void {
  e.dataTransfer.setData(DND_REMINDER_MIME, reminderId)
  e.dataTransfer.effectAllowed = 'move'
}

export function setTaskDrag(e: React.DragEvent, fromIso: string, taskId: string): void {
  e.dataTransfer.setData(DND_TASK_MIME, JSON.stringify({ fromIso, taskId }))
  e.dataTransfer.effectAllowed = 'move'
}

export function parseDropPayload(e: React.DragEvent): AgendaDropPayload {
  const reminderId = e.dataTransfer.getData(DND_REMINDER_MIME)
  if (reminderId) return { kind: 'reminder', reminderId }
  const rawTask = e.dataTransfer.getData(DND_TASK_MIME)
  if (rawTask) {
    try {
      const parsed = JSON.parse(rawTask) as { fromIso?: unknown; taskId?: unknown }
      if (typeof parsed.fromIso === 'string' && typeof parsed.taskId === 'string') {
        return { kind: 'task', fromIso: parsed.fromIso, taskId: parsed.taskId }
      }
    } catch {
      /* ignore invalid payload */
    }
  }
  return null
}

export function makeIso(y: number, m0: number, d: number): string {
  return `${y}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function parseIso(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.split('-').map(Number)
  return { year: y, month: (m || 1) - 1, day: d || 1 }
}

export function stepIso(iso: string, deltaDays: number): string {
  const { year, month, day } = parseIso(iso)
  const dt = new Date(year, month, day + deltaDays)
  return makeIso(dt.getFullYear(), dt.getMonth(), dt.getDate())
}

/** Destino natural al posponer una tarea: días pasados -> Hoy; hoy o futuro -> día siguiente. */
export function postponeTargetIso(fromIso: string, todayIso: string): {
  targetIso: string
  label: string
} {
  if (fromIso < todayIso) {
    return { targetIso: todayIso, label: 'Mover a hoy' }
  }
  return {
    targetIso: stepIso(fromIso, 1),
    label: fromIso === todayIso ? 'Posponer a mañana' : 'Mover al día siguiente'
  }
}

/** Convierte getDay() (0=Dom..6=Sáb) a índice lunes-primero (0=Lun..6=Dom). */
export function mondayIndex(jsDay: number): number {
  return (jsDay + 6) % 7
}

export function buildMonthGrid(year: number, month: number, todayIso: string): DayCell[] {
  const first = new Date(year, month, 1)
  const startOffset = mondayIndex(first.getDay())
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7

  const cells: DayCell[] = []
  for (let i = 0; i < totalCells; i++) {
    const dt = new Date(year, month, 1 - startOffset + i)
    const y = dt.getFullYear()
    const m = dt.getMonth()
    const d = dt.getDate()
    const iso = makeIso(y, m, d)
    const wIdx = mondayIndex(dt.getDay())
    cells.push({
      iso,
      day: d,
      month: m,
      year: y,
      weekdayIdx: wIdx,
      inMonth: m === month && y === year,
      isToday: iso === todayIso,
      isWeekend: wIdx >= 5
    })
  }
  return cells
}

export function buildWeekCells(anchorIso: string, activeMonth: number, todayIso: string): DayCell[] {
  const { year, month, day } = parseIso(anchorIso)
  const anchor = new Date(year, month, day)
  const offset = mondayIndex(anchor.getDay())
  const cells: DayCell[] = []
  for (let i = 0; i < 7; i++) {
    const dt = new Date(year, month, day - offset + i)
    const y = dt.getFullYear()
    const m = dt.getMonth()
    const d = dt.getDate()
    const iso = makeIso(y, m, d)
    cells.push({
      iso,
      day: d,
      month: m,
      year: y,
      weekdayIdx: i,
      inMonth: m === activeMonth,
      isToday: iso === todayIso,
      isWeekend: i >= 5
    })
  }
  return cells
}

export function sortDayReminders(list: Reminder[]): Reminder[] {
  return list.sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1
    const aEx = isExamReminder(a)
    const bEx = isExamReminder(b)
    if (aEx !== bEx) return aEx ? -1 : 1
    return (a.time ?? '99:99').localeCompare(b.time ?? '99:99')
  })
}

/** Extrae una línea candidata a examen escrita en texto libre si aún no está vinculada. */
export function detectUnlinkedExamLine(text: string, dayReminders: Reminder[]): string | null {
  if (!text || !EXAM_LINE_RE.test(text)) return null
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    if (EXAM_LINE_RE.test(line)) {
      const clean = line.replace(BULLET_PREFIX_RE, '').slice(0, 80)
      const lower = clean.toLowerCase()
      const exists = dayReminders.some((r) => r.title.trim().toLowerCase() === lower)
      if (!exists) return clean
    }
  }
  return null
}
