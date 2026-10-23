import { useEffect } from 'react'
import { useData } from '../context/DataContext'
import { useSettings } from '../context/SettingsContext'
import { daysLabel, localDateStr } from '../lib/dates'
import { EXAM_NOTIFY_DAYS, upcomingExams } from '../lib/exams'

/**
 * Lanza una notificación del sistema cuando un examen está cerca.
 * Una vez al día por examen (se recuerda en localStorage).
 */
export function useExamAlerts(): void {
  const { reminders, ready } = useData()
  const { settings } = useSettings()
  const enabled = settings.examAlerts?.enabled ?? true
  const notifyDays = settings.examAlerts?.days ?? EXAM_NOTIFY_DAYS

  useEffect(() => {
    if (!ready || !enabled || typeof Notification === 'undefined') return
    const today = localDateStr()
    upcomingExams(reminders, notifyDays).forEach(({ reminder, days }) => {
      const key = `exam-alert:${reminder.id}:${today}`
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
      const show = (): void => {
        new Notification(`📚 Examen ${daysLabel(days)}`, {
          body: `${reminder.title}. ¡Tú puedes con esto!`
        })
      }
      if (Notification.permission === 'granted') show()
      else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then((p) => p === 'granted' && show())
      }
    })
  }, [reminders, ready, enabled, notifyDays])
}
