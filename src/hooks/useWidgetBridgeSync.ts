import { useEffect } from 'react'
import {
  useAgenda,
  useDataReady,
  useReminders,
  useSessions,
  useSubjects
} from '../context/DataContext'
import { usePomodoro, useRemaining } from '../context/PomodoroContext'
import { useTodayIso } from './useTodayIso'
import { buildWidgetStudyData, syncWidgetData } from '../services/widgetBridge'

/**
 * Sincroniza un resumen del estado de estudio con SharedPreferences y los App Widgets
 * nativos en Android cada vez que cambian las asignaturas, tareas, sesiones o Pomodoro.
 */
export function useWidgetBridgeSync(): void {
  const dataReady = useDataReady()
  const subjects = useSubjects()
  const reminders = useReminders()
  const sessions = useSessions()
  const agenda = useAgenda()
  const today = useTodayIso()
  const { phase, running, total } = usePomodoro()
  const remaining = useRemaining()

  // Cuando el temporizador está corriendo, agrupar por minuto para no saturar SharedPreferences cada segundo
  const remainingBucket = running ? Math.ceil(remaining / 60) * 60 : Math.floor(remaining)

  useEffect(() => {
    if (!dataReady) return
    const timer = setTimeout(() => {
      const payload = buildWidgetStudyData({
        subjects,
        reminders,
        sessions,
        agenda,
        today,
        pomodoro: {
          phase,
          running,
          remainingSec: remainingBucket,
          totalSec: total
        }
      })
      void syncWidgetData(payload)
    }, 250)

    return () => clearTimeout(timer)
  }, [dataReady, subjects, reminders, sessions, agenda, today, phase, running, remainingBucket, total])
}
