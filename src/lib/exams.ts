import type { Reminder } from '../shared/types'
import { daysLeft } from './dates'

/** Desde cuántos días antes se destaca un examen en el widget y el aviso superior. */
export const EXAM_ALERT_DAYS = 7
/** Desde cuántos días antes se lanza una notificación del sistema. */
export const EXAM_NOTIFY_DAYS = 3

const EXAM_TITLE_RE = /\b(examen|ex[aá]menes|parcial|convocatoria)\b/i

/** Considera un recordatorio como examen si tiene el check o si su título empieza por «examen» / «parcial» / «final». */
export function isExamReminder(r: Reminder): boolean {
  if (r.isExam) return true
  return EXAM_TITLE_RE.test(r.title)
}

export interface UpcomingExam {
  reminder: Reminder
  days: number
}

/** Exámenes pendientes con fecha entre hoy y `withinDays`, el más cercano primero. */
export function upcomingExams(reminders: Reminder[], withinDays: number): UpcomingExam[] {
  const out: UpcomingExam[] = []
  for (const r of reminders) {
    if (r.done || !isExamReminder(r)) continue
    const days = daysLeft(r.date)
    if (days !== null && days >= 0 && days <= withinDays) {
      out.push({ reminder: r, days })
    }
  }
  out.sort((a, b) => a.days - b.days)
  return out
}

export type Urgency = 'critical' | 'soon' | 'normal'

export function urgencyOf(days: number): Urgency {
  if (days <= 1) return 'critical'
  if (days <= EXAM_ALERT_DAYS) return 'soon'
  return 'normal'
}
