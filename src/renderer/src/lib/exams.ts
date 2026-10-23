import type { Reminder } from '../../../shared/types'
import { daysLeft } from './dates'

/** Desde cuántos días antes se destaca un examen en el widget y el aviso superior. */
export const EXAM_ALERT_DAYS = 7
/** Desde cuántos días antes se lanza una notificación del sistema. */
export const EXAM_NOTIFY_DAYS = 3

export interface UpcomingExam {
  reminder: Reminder
  days: number
}

/** Exámenes pendientes con fecha entre hoy y `withinDays`, el más cercano primero. */
export function upcomingExams(reminders: Reminder[], withinDays: number): UpcomingExam[] {
  return reminders
    .filter((r) => r.isExam && !r.done)
    .map((r) => ({ reminder: r, days: daysLeft(r.date) }))
    .filter((x): x is UpcomingExam => x.days !== null && x.days >= 0 && x.days <= withinDays)
    .sort((a, b) => a.days - b.days)
}

export type Urgency = 'critical' | 'soon' | 'normal'

export function urgencyOf(days: number): Urgency {
  if (days <= 1) return 'critical'
  if (days <= EXAM_ALERT_DAYS) return 'soon'
  return 'normal'
}
