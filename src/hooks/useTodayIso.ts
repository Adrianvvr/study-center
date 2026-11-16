import { useEffect, useState } from 'react'
import { localDateStr } from '../lib/dates'

/**
 * Devuelve la fecha local 'YYYY-MM-DD' de hoy y se actualiza automáticamente
 * al cruzar la medianoche o al despertar el equipo de suspensión.
 */
export function useTodayIso(): string {
  const [today, setToday] = useState(() => localDateStr())

  useEffect(() => {
    const sync = (): void => {
      const nowStr = localDateStr()
      setToday((prev) => (prev === nowStr ? prev : nowStr))
    }

    const now = new Date()
    const nextMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      2
    ).getTime()
    const delay = Math.max(1000, nextMidnight - now.getTime())

    const timer = setTimeout(sync, delay)
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') sync()
    }

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', sync)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', sync)
    }
  }, [today])

  return today
}
