import { useEffect } from 'react'
import { useDataReady, useReminders } from '../context/DataContext'
import { useSettings } from '../context/SettingsContext'
import { daysLabel, daysLeft, localDateStr } from '../lib/dates'
import { EXAM_NOTIFY_DAYS, isExamReminder, upcomingExams } from '../lib/exams'

function fireNotification(title: string, body: string): void {
  const show = (): void => {
    new Notification(title, { body })
  }
  if (Notification.permission === 'granted') show()
  else if (Notification.permission !== 'denied') {
    Notification.requestPermission().then((p) => p === 'granted' && show())
  }
}

/**
 * Lanza notificaciones del sistema para exámenes próximos y recordatorios que vencen hoy.
 * Una vez al día por elemento (se recuerda en localStorage) y se reevalúa si pasa la medianoche.
 */
export function useExamAlerts(): void {
  const reminders = useReminders()
  const ready = useDataReady()
  const { settings } = useSettings()
  const examEnabled = settings.examAlerts?.enabled ?? true
  const notifyDays = settings.examAlerts?.days ?? EXAM_NOTIFY_DAYS
  const reminderEnabled = settings.reminderAlerts ?? true

  useEffect(() => {
    if (!ready || typeof Notification === 'undefined') return

    const check = (): void => {
      const today = localDateStr()

      if (examEnabled) {
        upcomingExams(reminders, notifyDays).forEach(({ reminder, days }) => {
          const key = `exam-alert:${reminder.id}:${today}`
          if (localStorage.getItem(key)) return
          localStorage.setItem(key, '1')
          fireNotification(
            `📚 Examen ${daysLabel(days)}`,
            `${reminder.title}${reminder.time ? ` (${reminder.time})` : ''}. ¡Tú puedes con esto!`
          )
        })
      }

      if (reminderEnabled) {
        reminders
          .filter((r) => !r.done && !isExamReminder(r) && daysLeft(r.date) === 0)
          .forEach((r) => {
            const key = `rem-alert:${r.id}:${today}`
            if (localStorage.getItem(key)) return
            localStorage.setItem(key, '1')
            fireNotification(
              '🔔 Recordatorio para hoy',
              `${r.title}${r.time ? ` · ${r.time}` : ''}`
            )
          })
      }
    }

    check()
    const id = setInterval(check, 30 * 60 * 1000)
    return () => clearInterval(id)
  }, [reminders, ready, examEnabled, notifyDays, reminderEnabled])
}
