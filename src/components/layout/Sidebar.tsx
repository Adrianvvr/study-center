import { motion } from 'framer-motion'
import { Keyboard, Pause, Play } from 'lucide-react'
import logoUrl from '../../assets/logo.png'
import { NAV_ITEMS, type PageId } from '../../lib/nav'
import { useSettings } from '../../context/SettingsContext'
import { usePomodoro, useRemaining } from '../../context/PomodoroContext'
import { useData } from '../../context/DataContext'

interface Props {
  page: PageId
  onNavigate: (p: PageId) => void
  onHelp: () => void
}

/**
 * Mini control de Pomodoro aislado en su propio componente para que el tick (4x/s)
 * solo repinte este bloque y nunca el resto de la barra lateral.
 */
function SidebarPomodoro({
  compact,
  onOpenPomodoro
}: {
  compact: boolean
  onOpenPomodoro: () => void
}): React.JSX.Element {
  const { phase, running, total, subjectId, start, pause } = usePomodoro()
  const remaining = useRemaining()
  const { subjects } = useData()

  const activeOrPaused = running || remaining < total - 0.5
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
  const ss = String(Math.floor(remaining % 60)).padStart(2, '0')
  const subject = subjectId ? subjects.find((s) => s.id === subjectId) : undefined
  const phaseLabel = phase === 'study' ? 'Estudio' : 'Descanso'

  return (
    <div
      className={`mt-auto rounded-xl border transition ${
        running
          ? 'border-accent/60 bg-accent-soft/80 shadow-xs'
          : activeOrPaused
            ? 'border-line bg-surface-strong/75'
            : 'border-line/60 bg-surface/50 hover:border-line'
      } ${compact ? 'p-1' : 'p-1 lg:p-1.5'}`}
    >
      <div
        className={`flex items-center gap-1 ${
          compact ? 'flex-col' : 'flex-col lg:flex-row lg:justify-between lg:gap-1.5'
        }`}
      >
        <button
          type="button"
          onClick={running ? pause : start}
          aria-label={running ? 'Pausar Pomodoro' : 'Iniciar Pomodoro'}
          title={running ? 'Pausar (Espacio)' : `Iniciar ${phaseLabel.toLowerCase()} (Espacio)`}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${
            compact ? '' : 'lg:order-2'
          } ${
            running
              ? 'bg-accent text-bg shadow-xs'
              : 'bg-accent-soft text-accent-strong hover:bg-accent hover:text-bg'
          }`}
        >
          {running ? <Pause size={13} /> : <Play size={13} />}
        </button>

        <button
          type="button"
          onClick={onOpenPomodoro}
          aria-label={`Abrir Pomodoro. ${phaseLabel}, quedan ${mm}:${ss}${subject ? `, ${subject.name}` : ''}`}
          title={`${phaseLabel}: ${mm}:${ss}${subject ? ` · ${subject.name}` : ''} (clic para abrir Pomodoro)`}
          className={`flex min-w-0 items-center gap-1 rounded-lg py-0.5 text-left transition hover:bg-accent-soft/60 ${
            compact
              ? 'w-full justify-center px-0.5'
              : 'w-full justify-center px-0.5 lg:order-1 lg:w-auto lg:flex-1 lg:justify-start lg:gap-2 lg:px-1.5 lg:py-1'
          }`}
        >
          <span
            className={`shrink-0 rounded-full ${
              compact ? 'h-1.5 w-1.5' : 'h-1.5 w-1.5 lg:h-2 lg:w-2'
            } ${running ? 'animate-pulse' : ''}`}
            style={{
              backgroundColor: subject?.color ?? (running ? 'var(--accent-strong)' : 'var(--muted)')
            }}
          />
          <div className={compact ? 'min-w-0' : 'min-w-0 lg:flex-1'}>
            <p
              className={`font-mono tabular-nums ${
                compact
                  ? 'text-[10px] font-semibold text-accent-strong'
                  : 'text-[10px] font-semibold text-accent-strong lg:text-xs lg:font-bold lg:text-ink'
              }`}
            >
              {mm}:{ss}
            </p>
            {!compact && (
              <p className="hidden truncate text-[10px] text-muted lg:block">
                {subject ? subject.name : phaseLabel}
              </p>
            )}
          </div>
        </button>
      </div>
    </div>
  )
}

export default function Sidebar({ page, onNavigate, onHelp }: Props): React.JSX.Element {
  const compact = useSettings().settings.layout === 'compact'

  return (
    <aside
      className={`glass m-2 mr-0 flex shrink-0 flex-col gap-2 p-2 transition-[width] duration-300 sm:m-3 sm:mr-0 sm:p-2.5 xl:p-3 ${
        compact ? 'w-[72px] items-center' : 'w-[72px] items-center lg:w-48 lg:items-stretch xl:w-56'
      }`}
    >
      <div
        className={`mb-2 flex items-center gap-2.5 pt-2 text-accent-strong lg:mb-4 ${
          compact ? 'justify-center px-0' : 'justify-center px-0 lg:justify-start lg:px-2'
        }`}
      >
        <img
          src={logoUrl}
          alt="Study Center"
          className="h-7 w-7 shrink-0 rounded-lg object-cover shadow-2xs"
        />
        {!compact && (
          <span className="hidden text-lg font-semibold text-ink lg:inline">Study Center</span>
        )}
      </div>

      <nav
        className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto"
        aria-label="Navegación principal"
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon }, i) => {
          const active = page === id
          return (
            <button
              key={id}
              onClick={() => onNavigate(id)}
              title={`${label} (Ctrl+${i + 1})`}
              aria-label={label}
              aria-keyshortcuts={`Control+${i + 1}`}
              aria-current={active ? 'page' : undefined}
              className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                compact ? 'justify-center' : 'justify-center lg:justify-start'
              } ${active ? 'text-accent-strong' : 'text-muted hover:text-ink'}`}
            >
              {active && (
                <motion.span
                  layoutId="nav-active"
                  className="absolute inset-0 rounded-xl bg-accent-soft"
                  transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                />
              )}
              <Icon size={20} className="relative" />
              {!compact && <span className="relative hidden lg:inline">{label}</span>}
            </button>
          )
        })}
      </nav>

      <div className="mt-auto w-full space-y-1.5">
        <SidebarPomodoro compact={compact} onOpenPomodoro={() => onNavigate('pomodoro')} />

        <button
          onClick={onHelp}
          title="Atajos de teclado (? o F1)"
          aria-label="Atajos de teclado"
          aria-keyshortcuts="F1"
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted transition-colors hover:text-ink ${
            compact ? 'justify-center' : 'justify-center lg:justify-start'
          }`}
        >
          <Keyboard size={20} />
          {!compact && <span className="hidden lg:inline">Atajos</span>}
        </button>
      </div>
    </aside>
  )
}
