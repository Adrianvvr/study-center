import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useSettings } from './SettingsContext'
import { useDataActions, useSessions, useSubjects } from './DataContext'
import { playChime } from '../lib/chime'
import { localDateStr } from '../lib/dates'
import { useTodayIso } from '../hooks/useTodayIso'
import { platformAdapter } from '../services/platformAdapter'

export type Phase = 'study' | 'short' | 'long'

const STATE_KEY = 'study-center:pomo-state'
const MAX_STALE_MS = 12 * 60 * 60 * 1000 // 12 horas

interface PersistedPomoState {
  phase: Phase
  spent: number
  startedAt: number | null
  savedAt: number
}

function loadPersistedState(): { phase: Phase; spent: number; startedAt: number | null } {
  try {
    const raw = localStorage.getItem(STATE_KEY)
    if (!raw) return { phase: 'study', spent: 0, startedAt: null }
    const parsed = JSON.parse(raw) as Partial<PersistedPomoState>
    if (
      !parsed ||
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > MAX_STALE_MS
    ) {
      localStorage.removeItem(STATE_KEY)
      return { phase: 'study', spent: 0, startedAt: null }
    }
    const phase: Phase =
      parsed.phase === 'short' || parsed.phase === 'long' ? parsed.phase : 'study'
    const spent =
      typeof parsed.spent === 'number' && Number.isFinite(parsed.spent) && parsed.spent >= 0
        ? parsed.spent
        : 0
    const startedAt =
      typeof parsed.startedAt === 'number' && Number.isFinite(parsed.startedAt)
        ? parsed.startedAt
        : null
    return { phase, spent, startedAt }
  } catch {
    return { phase: 'study', spent: 0, startedAt: null }
  }
}

function notifyPhaseEnd(title: string, body: string): void {
  try {
    if (typeof Notification === 'undefined') return
    if (Notification.permission === 'granted') {
      new Notification(title, { body })
    }
  } catch {
    /* ignore */
  }
}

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
  /** Guarda los minutos completos estudiados hasta ahora en la sesión actual y reinicia el contador */
  logElapsedStudy: () => number
  /** Panel rápido superpuesto de Pomodoro (accesible sin salir ni recargar la vista actual) */
  panelOpen: boolean
  openPanel: () => void
  closePanel: () => void
  togglePanel: () => void
}

const Ctx = createContext<PomodoroCtx | null>(null)
/** Segundos restantes: contexto aparte porque cambia 1 vez por segundo y solo lo lee el reloj. */
const RemainingCtx = createContext<number>(0)

/**
 * El temporizador vive en un contexto global para que siga corriendo al cambiar de página.
 * Se basa en marcas de tiempo (no en contar ticks), así que no se desfasa y sobrevive a recargas.
 */
export function PomodoroProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const { settings } = useSettings()
  const cfg = settings.pomodoro

  const initial = useMemo(() => loadPersistedState(), [])
  const [phase, setPhaseState] = useState<Phase>(initial.phase)
  const [spent, setSpent] = useState(initial.spent) // segundos acumulados al pausar
  const [startedAt, setStartedAt] = useState<number | null>(initial.startedAt)
  const [tickSec, setTickSec] = useState<number | null>(null)
  const subjects = useSubjects()
  const history = useSessions()
  const { addSession } = useDataActions()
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
  const today = useTodayIso()
  const sessions = useMemo(
    () => history.reduce((acc, s) => (s.date === today ? acc + 1 : acc), 0),
    [history, today]
  )
  const [rewardId, setRewardId] = useState(0)
  const [rewardVisible, setRewardVisible] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)

  const dismissReward = useCallback(() => setRewardVisible(false), [])
  const openPanel = useCallback(() => setPanelOpen(true), [])
  const closePanel = useCallback(() => setPanelOpen(false), [])
  const togglePanel = useCallback(() => setPanelOpen((o) => !o), [])

  const total =
    (phase === 'study'
      ? cfg.studyMinutes
      : phase === 'short'
        ? cfg.shortBreakMinutes
        : cfg.longBreakMinutes) * 60
  const running = startedAt !== null
  const pausedRemaining = Math.max(0, total - spent)
  const remaining = running ? (tickSec ?? Math.floor(pausedRemaining)) : pausedRemaining

  // Persiste el estado activo para no perder la sesión si se recarga o cierra la ventana
  useEffect(() => {
    try {
      if (startedAt === null && spent <= 0 && phase === 'study') {
        localStorage.removeItem(STATE_KEY)
      } else {
        const payload: PersistedPomoState = {
          phase,
          spent,
          startedAt,
          savedAt: Date.now()
        }
        localStorage.setItem(STATE_KEY, JSON.stringify(payload))
      }
    } catch {
      /* ignore */
    }
  }, [phase, spent, startedAt])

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
          const nextBreak = done % cfg.sessionsBeforeLongBreak === 0 ? 'long' : 'short'
          const breakMin = nextBreak === 'long' ? cfg.longBreakMinutes : cfg.shortBreakMinutes
          notifyPhaseEnd(
            '🎉 ¡Sesión de estudio completada!',
            `Has sumado ${cfg.studyMinutes} min. Toca descansar ${breakMin} min.`
          )
          goTo(nextBreak)
        } else {
          notifyPhaseEnd('⏰ ¡Fin del descanso!', 'Listo para otra sesión de concentración.')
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
    cfg.shortBreakMinutes,
    cfg.longBreakMinutes,
    cfg.sessionsBeforeLongBreak,
    goTo,
    addSession
  ])

  // Muestra el tiempo en el título de la ventana y el progreso en la barra de tareas de Windows
  const secondsLeft = Math.floor(remaining)
  useEffect(() => {
    if (!running) {
      document.title = document.documentElement.dataset.pageTitle || 'Study Center'
      platformAdapter.win.setProgress(-1)
      return
    }
    const m = Math.floor(secondsLeft / 60)
    const s = secondsLeft % 60
    document.title = `${m}:${String(s).padStart(2, '0')} · ${phase === 'study' ? 'Estudio' : 'Descanso'}`
    if (total > 0) {
      platformAdapter.win.setProgress(Math.min(1, Math.max(0, 1 - secondsLeft / total)))
    }
  }, [running, secondsLeft, phase, total])

  useEffect(() => {
    return () => {
      platformAdapter.win.setProgress(-1)
    }
  }, [])

  const getElapsedSec = useCallback((): number => {
    return spent + (startedAt !== null ? (Date.now() - startedAt) / 1000 : 0)
  }, [spent, startedAt])

  const logElapsedStudy = useCallback((): number => {
    if (phase !== 'study') return 0
    const mins = Math.floor(getElapsedSec() / 60)
    if (mins < 1) return 0
    addSession({
      subjectId,
      date: localDateStr(),
      minutes: mins,
      endedAt: new Date().toISOString()
    })
    setSpent(0)
    setStartedAt(null)
    setTickSec(null)
    return mins
  }, [phase, getElapsedSec, addSession, subjectId])

  const confirmDiscardIfNeeded = useCallback((): boolean => {
    if (phase !== 'study') return true
    const mins = Math.floor(getElapsedSec() / 60)
    if (mins < 5) return true
    return confirm(
      `Llevas ${mins} min de estudio en esta sesión.\n¿Seguro que quieres descartarlos sin guardar? (Puedes usar «Registrar ${mins} min» para sumarlos a tus estadísticas).`
    )
  }, [phase, getElapsedSec])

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
    if (!confirmDiscardIfNeeded()) return
    setSpent(0)
    setStartedAt(null)
    setTickSec(null)
  }, [confirmDiscardIfNeeded])

  const skip = useCallback(() => {
    if (!confirmDiscardIfNeeded()) return
    if (phase === 'study') {
      const nextBreak =
        sessions > 0 && (sessions + 1) % cfg.sessionsBeforeLongBreak === 0 ? 'long' : 'short'
      goTo(nextBreak)
    } else {
      goTo('study')
    }
  }, [confirmDiscardIfNeeded, goTo, phase, sessions, cfg.sessionsBeforeLongBreak])

  const setPhase = useCallback(
    (p: Phase) => {
      if (p === phase) return
      if (!confirmDiscardIfNeeded()) return
      goTo(p)
    },
    [phase, confirmDiscardIfNeeded, goTo]
  )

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
      dismissReward,
      start,
      pause,
      reset,
      skip,
      setPhase,
      logElapsedStudy,
      panelOpen,
      openPanel,
      closePanel,
      togglePanel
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
      dismissReward,
      start,
      pause,
      reset,
      skip,
      setPhase,
      logElapsedStudy,
      panelOpen,
      openPanel,
      closePanel,
      togglePanel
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
