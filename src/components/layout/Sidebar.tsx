import { memo } from 'react'
import { motion } from 'framer-motion'
import { CloudOff, Keyboard, Pause, Play, RefreshCw, Search } from 'lucide-react'
import logoUrl from '../../assets/logo.png'
import { NAV_ITEMS, type PageId } from '../../lib/nav'
import { useSettings } from '../../context/SettingsContext'
import { usePomodoro, useRemaining } from '../../context/PomodoroContext'
import { useSubjects } from '../../context/DataContext'
import { useSync } from '../../context/SyncContext'
import { RemindersTrigger } from '../reminders/RemindersWidget'

interface Props {
  page: PageId
  onNavigate: (p: PageId) => void
  onPreloadPage?: (p: PageId) => void
  onHelp: () => void
  onSearch: () => void
  remindersOpen: boolean
  onToggleReminders: () => void
  pomodoroOpen: boolean
  onTogglePomodoroPanel: () => void
}

/**
 * Mini control de Pomodoro aislado en su propio componente para que el tick (1x/s)
 * solo repinte este bloque y nunca el resto de la barra lateral.
 */
const SidebarPomodoro = memo(function SidebarPomodoro({
  compact,
  isPomodoroPage,
  panelOpen,
  onTogglePanel
}: {
  compact: boolean
  isPomodoroPage: boolean
  panelOpen: boolean
  onTogglePanel: () => void
}): React.JSX.Element {
  const { phase, running, total, subjectId, start, pause } = usePomodoro()
  const remaining = useRemaining()
  const subjects = useSubjects()

  const activeOrPaused = running || remaining < total - 0.5
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0')
  const ss = String(Math.floor(remaining % 60)).padStart(2, '0')
  const subject = subjectId ? subjects.find((s) => s.id === subjectId) : undefined
  const phaseLabel = phase === 'study' ? 'Estudio' : 'Descanso'

  return (
    <div
      className={`mt-auto rounded-xl border transition ${
        panelOpen
          ? 'border-accent bg-accent-soft/90 ring-1 ring-accent/60 shadow-xs'
          : running
            ? 'border-accent/60 bg-accent-soft/80 shadow-xs'
            : activeOrPaused
              ? 'border-line bg-surface-strong/75'
              : 'border-line/60 bg-surface/50 hover:border-line'
      } ${compact ? 'p-1' : 'p-1 md:p-1.5'}`}
    >
      <div
        className={`flex items-center gap-1 ${
          compact ? 'flex-col' : 'flex-col md:flex-row md:justify-between md:gap-1.5'
        }`}
      >
        <button
          type="button"
          onClick={running ? pause : start}
          aria-label={running ? 'Pausar Pomodoro' : 'Iniciar Pomodoro'}
          title={running ? 'Pausar (Espacio)' : `Iniciar ${phaseLabel.toLowerCase()} (Espacio)`}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${
            compact ? '' : 'md:order-2'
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
          onClick={onTogglePanel}
          aria-expanded={isPomodoroPage ? undefined : panelOpen}
          aria-keyshortcuts="Control+Shift+P"
          aria-label={`Abrir panel de Pomodoro. ${phaseLabel}, quedan ${mm}:${ss}${subject ? `, ${subject.name}` : ''}`}
          title={
            isPomodoroPage
              ? `${phaseLabel}: ${mm}:${ss}${subject ? ` · ${subject.name}` : ''}`
              : `${phaseLabel}: ${mm}:${ss}${subject ? ` · ${subject.name}` : ''} (clic para abrir panel rápido sin salir · Ctrl+Mayús+P)`
          }
          className={`flex min-w-0 items-center gap-1 rounded-lg py-0.5 text-left transition hover:bg-accent-soft/60 ${
            compact
              ? 'w-full justify-center px-0.5'
              : 'w-full justify-center px-0.5 md:order-1 md:w-auto md:flex-1 md:justify-start md:gap-2 md:px-1.5 md:py-1'
          }`}
        >
          <span
            className={`shrink-0 rounded-full ${
              compact ? 'h-1.5 w-1.5' : 'h-1.5 w-1.5 md:h-2 md:w-2'
            } ${running ? 'animate-pulse' : ''}`}
            style={{
              backgroundColor: subject?.color ?? (running ? 'var(--accent-strong)' : 'var(--muted)')
            }}
          />
          <div className={compact ? 'min-w-0' : 'min-w-0 md:flex-1'}>
            <p
              className={`font-mono tabular-nums ${
                compact
                  ? 'text-[10px] font-semibold text-accent-strong'
                  : 'text-[10px] font-semibold text-accent-strong md:text-xs md:font-bold md:text-ink'
              }`}
            >
              {mm}:{ss}
            </p>
            {!compact && (
              <p className="hidden truncate text-[10px] text-muted md:block">
                {subject ? subject.name : phaseLabel}
              </p>
            )}
          </div>
        </button>
      </div>
    </div>
  )
})

const Sidebar = memo(function Sidebar({
  page,
  onNavigate,
  onPreloadPage,
  onHelp,
  onSearch,
  remindersOpen,
  onToggleReminders,
  pomodoroOpen,
  onTogglePomodoroPanel
}: Props): React.JSX.Element {
  const compact = useSettings().settings.layout === 'compact'
  const { status: syncStatus } = useSync()
  const row = `flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted transition-colors hover:text-ink ${
    compact ? 'justify-center' : 'justify-center md:justify-start'
  }`

  return (
    <aside
      className={`glass m-2 mr-0 flex shrink-0 flex-col gap-2 p-2 transition-[width] duration-300 sm:m-3 sm:mr-0 sm:p-2.5 xl:p-3 ${
        compact ? 'w-[72px] items-center' : 'w-[72px] items-center md:w-48 md:items-stretch xl:w-56'
      }`}
    >
      <div
        className={`mb-1 flex items-center gap-2.5 pt-2 text-accent-strong md:mb-2 ${
          compact ? 'justify-center px-0' : 'justify-center px-0 md:justify-start md:px-2'
        }`}
      >
        <img
          src={logoUrl}
          alt="Study Center"
          className="h-7 w-7 shrink-0 rounded-lg object-cover shadow-2xs"
        />
        {!compact && (
          <span className="hidden text-lg font-semibold text-ink md:inline">Study Center</span>
        )}
      </div>

      <button
        type="button"
        onClick={onSearch}
        title="Buscar y acciones rápidas (Ctrl+K)"
        aria-label="Buscar y acciones rápidas"
        aria-keyshortcuts="Control+K"
        className={`mb-1 flex w-full items-center gap-2.5 rounded-xl border border-line/70 bg-surface-strong/60 px-3 py-2 text-sm text-muted transition hover:border-accent hover:text-ink ${
          compact ? 'justify-center' : 'justify-center md:justify-start'
        }`}
      >
        <Search size={18} />
        {!compact && (
          <>
            <span className="hidden flex-1 text-left md:inline">Buscar…</span>
            <kbd className="hidden rounded bg-line/50 px-1.5 py-0.5 text-[10px] font-semibold md:inline">
              Ctrl K
            </kbd>
          </>
        )}
      </button>

      <nav
        className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto"
        aria-label="Navegación principal"
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon, group }, i) => {
          const active = page === id
          const showDivider = i > 0 && NAV_ITEMS[i - 1].group !== group
          return (
            <div key={id}>
              {showDivider && (
                <div role="separator" className="mx-2 my-2 h-px bg-line/60" aria-hidden="true" />
              )}
              <button
                type="button"
                onClick={() => onNavigate(id)}
                onMouseEnter={() => onPreloadPage?.(id)}
                onFocus={() => onPreloadPage?.(id)}
                title={`${label} (Ctrl+${i + 1})`}
                aria-label={label}
                aria-keyshortcuts={`Control+${i + 1}`}
                aria-current={active ? 'page' : undefined}
                className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  compact ? 'justify-center' : 'justify-center md:justify-start'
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
                {!compact && <span className="relative hidden md:inline">{label}</span>}
              </button>
            </div>
          )
        })}
      </nav>

      <div className="mt-auto w-full space-y-1.5">
        {(syncStatus === 'syncing' || syncStatus === 'offline' || syncStatus === 'error') && (
          <div
            title={
              syncStatus === 'syncing'
                ? 'Sincronizando con la nube…'
                : syncStatus === 'offline'
                  ? 'Sin conexión (guardado localmente)'
                  : 'Error de sincronización (revisa Ajustes)'
            }
            className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-[11px] text-muted ${
              compact ? 'justify-center' : 'justify-center md:justify-start'
            }`}
          >
            {syncStatus === 'syncing' ? (
              <RefreshCw size={13} className="shrink-0 animate-spin text-accent-strong" />
            ) : (
              <CloudOff
                size={13}
                className={`shrink-0 ${syncStatus === 'error' ? 'text-red-400' : 'text-amber-400'}`}
              />
            )}
            {!compact && (
              <span className="hidden truncate md:inline">
                {syncStatus === 'syncing'
                  ? 'Sincronizando…'
                  : syncStatus === 'offline'
                    ? 'Sin conexión'
                    : 'Error sync'}
              </span>
            )}
          </div>
        )}
        <RemindersTrigger compact={compact} open={remindersOpen} onToggle={onToggleReminders} />
        <SidebarPomodoro
          compact={compact}
          isPomodoroPage={page === 'pomodoro'}
          panelOpen={pomodoroOpen}
          onTogglePanel={onTogglePomodoroPanel}
        />

        <button
          onClick={onHelp}
          title="Atajos de teclado (? o F1)"
          aria-label="Atajos de teclado"
          aria-keyshortcuts="F1"
          className={row}
        >
          <Keyboard size={20} />
          {!compact && <span className="hidden md:inline">Atajos</span>}
        </button>
      </div>
    </aside>
  )
})

export default Sidebar
