import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useSettings } from './SettingsContext'
import { useData } from './DataContext'
import { playChime } from '../lib/chime'
import { localDateStr } from '../lib/dates'

export type Phase = 'study' | 'short' | 'long'

interface PomodoroCtx {
  phase: Phase
  running: boolean
  total: number
  /** Sesiones de estudio completadas hoy (persistidas) */
  sessions: number
  /** Asignatura a la que se asigna la sesión en curso */
  subjectId: string | null
  setSubjectId: (id: string | null) => void
  /** Cambia cada vez que se completa una sesión de estudio (dispara la recompensa) */
  rewardId: number
  dismissReward: () => void
  rewardVisible: boolean
  start: () => void
  pause: () => void
  reset: () => void
  skip: () => void
  setPhase: (p: Phase) => void
}

const Ctx = createContext<PomodoroCtx | null>(null)
/** Segundos restantes: contexto aparte porque cambia 4 veces por segundo y solo lo lee el reloj. */
const RemainingCtx = createContext<number>(0)

/**
 * El temporizador vive en un contexto global para que siga corriendo al cambiar de página.
 * Se basa en marcas de tiempo (no en contar ticks), así que no se desfasa.
 */
export function PomodoroProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const { settings } = useSettings()
  const cfg = settings.pomodoro

  const [phase, setPhaseState] = useState<Phase>('study')
  const [spent, setSpent] = useState(0) // segundos acumulados al pausar
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [tickSec, setTickSec] = useState<number | null>(null)
  const { subjects, sessions: history, addSession } = useData()
  const [rawSubjectId, setRawSubjectId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('study-center:pomo-subject') || null
    } catch {
      return null
    }
  })

  const setSubjectId = useCallback((id: string | null) => {
    setRawSubjectId(id)
    try {
      if (id) localStorage.setItem('study-center:pomo-subject', id)
      else localStorage.removeItem('study-center:pomo-subject')
    } catch {
      /* ignore */
    }
  }, [])

  const subjectId = useMemo(
    () => (rawSubjectId && subjects.some((s) => s.id === rawSubjectId) ? rawSubjectId : null),
    [rawSubjectId, subjects]
  )
  const today = localDateStr()
  const sessions = useMemo(
    () => history.reduce((acc, s) => (s.date === today ? acc + 1 : acc), 0),
    [history, today]
  )
  const [rewardId, setRewardId] = useState(0)
  const [rewardVisible, setRewardVisible] = useState(false)

  const total =
    (phase === 'study'
      ? cfg.studyMinutes
      : phase === 'short'
        ? cfg.shortBreakMinutes
        : cfg.longBreakMinutes) * 60
  const running = startedAt !== null
  const pausedRemaining = Math.max(0, total - spent)
  const remaining = running ? (tickSec ?? Math.floor(pausedRemaining)) : pausedRemaining

  const goTo = useCallback((p: Phase) => {
    setPhaseState(p)
    setSpent(0)
    setStartedAt(null)
    setTickSec(null)
  }, [])

  // Tick ligero en JS (250ms para precisión al terminar), pero solo repinta React 1 vez por segundo
  useEffect(() => {
    if (startedAt === null) return
    const updateTick = (): boolean => {
      const elapsedSec = spent + (Date.now() - startedAt) / 1000
      if (elapsedSec >= total) {
        playChime()
        if (phase === 'study') {
          const done = sessions + 1
          addSession({
            subjectId,
            date: localDateStr(),
            minutes: cfg.studyMinutes,
            endedAt: new Date().toISOString()
          })
          setRewardId((r) => r + 1)
          setRewardVisible(true)
          goTo(done % cfg.sessionsBeforeLongBreak === 0 ? 'long' : 'short')
        } else {
          goTo('study')
        }
        return true
      }
      const sec = Math.max(0, Math.floor(total - elapsedSec))
      setTickSec((prev) => (prev === sec ? prev : sec))
      return false
    }

    if (updateTick()) return
    const id = setInterval(updateTick, 250)
    return () => clearInterval(id)
  }, [
    startedAt,
    spent,
    total,
    phase,
    sessions,
    subjectId,
    cfg.studyMinutes,
    cfg.sessionsBeforeLongBreak,
    goTo,
    addSession
  ])

  // Muestra el tiempo en el título de la ventana
  const secondsLeft = Math.floor(remaining)
  useEffect(() => {
    if (!running) {
      document.title = 'Study Center'
      return
    }
    const m = Math.floor(secondsLeft / 60)
    const s = secondsLeft % 60
    document.title = `${m}:${String(s).padStart(2, '0')} · ${phase === 'study' ? 'Estudio' : 'Descanso'}`
  }, [running, secondsLeft, phase])

  const start = useCallback(() => {
    const t = Date.now()
    setTickSec(Math.max(0, Math.floor(total - spent)))
    setStartedAt(t)
  }, [total, spent])
  const pause = useCallback(() => {
    if (startedAt === null) return
    setSpent((s) => s + (Date.now() - startedAt) / 1000)
    setStartedAt(null)
    setTickSec(null)
  }, [startedAt])
  const reset = useCallback(() => {
    setSpent(0)
    setStartedAt(null)
    setTickSec(null)
  }, [])
  const skip = useCallback(() => {
    if (phase === 'study') {
      const nextBreak =
        sessions > 0 && (sessions + 1) % cfg.sessionsBeforeLongBreak === 0 ? 'long' : 'short'
      goTo(nextBreak)
    } else {
      goTo('study')
    }
  }, [goTo, phase, sessions, cfg.sessionsBeforeLongBreak])

  const value = useMemo<PomodoroCtx>(
    () => ({
      phase,
      running,
      total,
      sessions,
      subjectId,
      setSubjectId,
      rewardId,
      rewardVisible,
      dismissReward: () => setRewardVisible(false),
      start,
      pause,
      reset,
      skip,
      setPhase: goTo
    }),
    [
      phase,
      running,
      total,
      sessions,
      subjectId,
      setSubjectId,
      rewardId,
      rewardVisible,
      start,
      pause,
      reset,
      skip,
      goTo
    ]
  )
  return (
    <Ctx.Provider value={value}>
      <RemainingCtx.Provider value={remaining}>{children}</RemainingCtx.Provider>
    </Ctx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useRemaining(): number {
  return useContext(RemainingCtx)
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePomodoro(): PomodoroCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('usePomodoro debe usarse dentro de <PomodoroProvider>')
  return c
}
