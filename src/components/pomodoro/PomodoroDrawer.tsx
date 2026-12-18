import { memo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Check,
  ChevronDown,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Timer,
  X
} from 'lucide-react'
import { useSubjects } from '../../context/DataContext'
import { usePomodoro, useRemaining, type Phase } from '../../context/PomodoroContext'
import { useSettings } from '../../context/SettingsContext'
import { useDialogA11y } from '../../hooks/useDialogA11y'
import PomodoroSettings from './PomodoroSettings'

const PHASES: { id: Phase; label: string }[] = [
  { id: 'study', label: 'Estudio' },
  { id: 'short', label: 'Corto' },
  { id: 'long', label: 'Largo' }
]

const R = 84
const C = 2 * Math.PI * R

/**
 * Contenido del reloj aislado para que el tick (1x/s) solo repinte esta parte
 * cuando el cajón está abierto.
 */
function PomodoroDrawerBody(): React.JSX.Element {
  const {
    phase,
    running,
    total,
    sessions,
    subjectId,
    setSubjectId,
    start,
    pause,
    reset,
    skip,
    setPhase,
    logElapsedStudy
  } = usePomodoro()
  const remaining = useRemaining()
  const subjects = useSubjects()
  const cfg = useSettings().settings.pomodoro
  const [savedMinNotice, setSavedMinNotice] = useState<number | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
  const ss = String(Math.floor(remaining % 60)).padStart(2, '0')
  const progress = total > 0 ? 1 - remaining / total : 0
  const elapsedMin = phase === 'study' ? Math.floor(Math.max(0, total - remaining) / 60) : 0
  const doneInCycle = sessions % cfg.sessionsBeforeLongBreak

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
      <select
        value={subjects.some((s) => s.id === subjectId) ? (subjectId ?? '') : ''}
        onChange={(e) => setSubjectId(e.target.value || null)}
        aria-label="Asignatura que estudias"
        className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium outline-none focus:border-accent"
      >
        <option value="">¿Qué estudias? (sin asignatura)</option>
        {subjects.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>

      <div role="tablist" className="flex gap-1 rounded-full bg-accent-soft p-1">
        {PHASES.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={phase === p.id}
            onClick={() => setPhase(p.id)}
            className={`flex-1 rounded-full px-2.5 py-1 text-xs font-medium transition ${
              phase === p.id ? 'bg-accent text-bg shadow-xs' : 'text-muted hover:text-ink'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col items-center gap-4 pt-1">
        <div className="relative h-48 w-48">
          <svg viewBox="0 0 200 200" className="-rotate-90">
            <circle cx="100" cy="100" r={R} fill="none" stroke="var(--border)" strokeWidth="8" />
            <circle
              cx="100"
              cy="100"
              r={R}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - progress)}
              style={{
                transition: running ? 'stroke-dashoffset 1s linear' : 'stroke-dashoffset 0.3s ease'
              }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-4xl font-semibold tabular-nums">
              {mm}:{ss}
            </span>
            <span className="mt-1 text-xs text-muted">
              {phase === 'study' ? 'Concéntrate ✨' : 'Respira y descansa ☕'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={reset}
            aria-label="Reiniciar fase"
            title="Reiniciar fase (Alt+R)"
            aria-keyshortcuts="Alt+R"
            className="rounded-full bg-accent-soft p-2.5 text-accent-strong transition hover:scale-110"
          >
            <RotateCcw size={18} />
          </button>
          <button
            type="button"
            data-autofocus
            onClick={running ? pause : start}
            aria-label={running ? 'Pausar Pomodoro' : 'Iniciar Pomodoro'}
            title={running ? 'Pausar (Espacio)' : 'Iniciar (Espacio)'}
            className="rounded-full bg-accent p-4 text-bg shadow-lg transition hover:scale-105 active:scale-95"
          >
            {running ? <Pause size={24} /> : <Play size={24} />}
          </button>
          <button
            type="button"
            onClick={skip}
            aria-label="Saltar fase"
            title="Saltar fase (Alt+S)"
            aria-keyshortcuts="Alt+S"
            className="rounded-full bg-accent-soft p-2.5 text-accent-strong transition hover:scale-110"
          >
            <SkipForward size={18} />
          </button>
        </div>

        {elapsedMin >= 1 && (
          <button
            type="button"
            onClick={() => {
              const logged = logElapsedStudy()
              if (logged > 0) {
                setSavedMinNotice(logged)
                setTimeout(() => setSavedMinNotice(null), 3500)
              }
            }}
            title="Guarda los minutos que llevas en esta sesión dentro de tus estadísticas y reinicia el reloj"
            className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-accent-strong transition hover:border-accent hover:bg-accent-soft"
          >
            <Check size={13} /> Registrar {elapsedMin} min y reiniciar
          </button>
        )}

        {savedMinNotice !== null && (
          <p role="status" className="text-xs font-medium text-accent-strong">
            ✓ +{savedMinNotice} min añadidos a tu historial de hoy
          </p>
        )}

        <div className="flex items-center gap-2" aria-label="Progreso del ciclo">
          {Array.from({ length: cfg.sessionsBeforeLongBreak }, (_, i) => (
            <span
              key={i}
              className={`h-2 w-2 rounded-full transition ${
                i < doneInCycle ? 'bg-accent' : 'bg-line'
              }`}
            />
          ))}
          <span className="ml-1.5 text-xs text-muted">{sessions} hoy</span>
        </div>
      </div>

      <div className="rounded-xl border border-line/70 bg-surface/60">
        <button
          type="button"
          onClick={() => setSettingsOpen((o) => !o)}
          aria-expanded={settingsOpen}
          className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs font-medium text-ink transition hover:bg-accent-soft/50"
        >
          <SlidersHorizontal size={14} className="shrink-0 text-accent-strong" />
          <span className="flex-1">Ajustar tiempos</span>
          <span className="text-[11px] text-muted tabular-nums">
            {cfg.studyMinutes}/{cfg.shortBreakMinutes}/{cfg.longBreakMinutes} min
          </span>
          <ChevronDown
            size={14}
            className={`shrink-0 text-muted transition-transform ${settingsOpen ? 'rotate-180' : ''}`}
          />
        </button>
        {settingsOpen && (
          <div className="border-t border-line/60 px-3 pt-3 pb-3.5">
            <PomodoroSettings compact />
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Panel lateral superpuesto de Pomodoro. Permite ver, controlar y ajustar el reloj
 * desde cualquier página (incluidos PDFs y modo pantalla completa) sin desmontar ni recargar nada.
 */
const PomodoroDrawer = memo(function PomodoroDrawer({
  open,
  onClose,
  onOpenFullPage
}: {
  open: boolean
  onClose: () => void
  onOpenFullPage: () => void
}): React.JSX.Element {
  const { running } = usePomodoro()
  const drawerRef = useRef<HTMLElement>(null)
  useDialogA11y(open, onClose, drawerRef)

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Clic fuera para cerrar (velo sutil solo en móvil para separar barras) */}
          <div
            className="fixed inset-0 z-[55] bg-black/35 sm:bg-transparent"
            onClick={onClose}
            aria-hidden
          />
          <motion.aside
            ref={drawerRef}
            key="pomodoro-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Panel rápido de Pomodoro"
            tabIndex={-1}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={{ duration: 0.18 }}
            className="glass fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] right-[calc(0.75rem+env(safe-area-inset-right,0px))] bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-[58] flex w-[22rem] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden bg-surface-strong shadow-2xl outline-none"
          >
            <header className="flex items-center gap-2 border-b border-line px-4 py-3">
              <Timer size={17} className="text-accent-strong" />
              <h2 className="flex-1 text-sm font-semibold">Pomodoro</h2>
              {running && (
                <span className="flex items-center gap-1.5 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-strong">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                  Activo
                </span>
              )}
              <button
                type="button"
                onClick={onOpenFullPage}
                title="Abrir página completa de Pomodoro"
                aria-label="Abrir página completa de Pomodoro"
                className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink"
              >
                <Maximize2 size={14} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar panel de Pomodoro"
                title="Volver al estudio (Esc)"
                className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink"
              >
                <X size={16} />
              </button>
            </header>

            <PomodoroDrawerBody />

            <footer className="hidden border-t border-line/70 px-4 py-2 text-[11px] text-muted sm:block">
              <kbd className="rounded bg-line/50 px-1 py-0.5 font-mono text-[10px]">
                Ctrl+Mayús+P
              </kbd>{' '}
              abrir/cerrar ·{' '}
              <kbd className="rounded bg-line/50 px-1 py-0.5 font-mono text-[10px]">Esc</kbd> volver
              al estudio
            </footer>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
})

export default PomodoroDrawer

/**
 * Pastilla flotante de Pomodoro para el modo concentración (cuando la barra lateral está oculta).
 * Aislada en su propio componente para que el tick solo repinte esta pastilla.
 */
export const FloatingPomodoroPill = memo(function FloatingPomodoroPill(): React.JSX.Element {
  const { phase, running, total, subjectId, start, pause, panelOpen, togglePanel } = usePomodoro()
  const remaining = useRemaining()
  const subjects = useSubjects()

  const activeOrPaused = running || remaining < total - 0.5
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
  const ss = String(Math.floor(remaining % 60)).padStart(2, '0')
  const subject = subjectId ? subjects.find((s) => s.id === subjectId) : undefined
  const phaseLabel = phase === 'study' ? 'Estudio' : 'Descanso'

  return (
    <div
      className={`glass flex items-center gap-1 rounded-xl border px-1.5 py-1 shadow-sm transition ${
        running
          ? 'border-accent/60 bg-accent-soft/85'
          : activeOrPaused
            ? 'border-line bg-surface-strong/90'
            : 'border-line/70 bg-surface/85 opacity-85 hover:opacity-100'
      }`}
    >
      <button
        type="button"
        onClick={togglePanel}
        aria-expanded={panelOpen}
        aria-label={`Abrir panel de Pomodoro. ${phaseLabel}, quedan ${mm}:${ss}${subject ? `, ${subject.name}` : ''}`}
        title={`${phaseLabel}: ${mm}:${ss}${subject ? ` · ${subject.name}` : ''} (clic para abrir controles sin salir)`}
        className="flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-xs font-semibold transition hover:bg-accent-soft/70"
      >
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${running ? 'animate-pulse' : ''}`}
          style={{
            backgroundColor: subject?.color ?? (running ? 'var(--accent-strong)' : 'var(--muted)')
          }}
        />
        <span className="font-mono tabular-nums text-ink">
          {mm}:{ss}
        </span>
      </button>
      <button
        type="button"
        onClick={running ? pause : start}
        aria-label={running ? 'Pausar Pomodoro' : 'Iniciar Pomodoro'}
        title={running ? 'Pausar (Espacio)' : 'Iniciar (Espacio)'}
        className={`flex h-6 w-6 items-center justify-center rounded-lg transition ${
          running
            ? 'bg-accent text-bg'
            : 'bg-accent-soft text-accent-strong hover:bg-accent hover:text-bg'
        }`}
      >
        {running ? <Pause size={12} /> : <Play size={12} />}
      </button>
    </div>
  )
})
