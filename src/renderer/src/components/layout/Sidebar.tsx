import { motion } from 'framer-motion'
import { GraduationCap, Keyboard } from 'lucide-react'
import { NAV_ITEMS, type PageId } from '../../lib/nav'
import { useSettings } from '../../context/SettingsContext'

interface Props {
  page: PageId
  onNavigate: (p: PageId) => void
  onHelp: () => void
}

export default function Sidebar({ page, onNavigate, onHelp }: Props): React.JSX.Element {
  const compact = useSettings().settings.layout === 'compact'

  return (
    <aside
      className={`glass m-2 mr-0 flex shrink-0 flex-col gap-2 p-2 transition-[width] duration-300 sm:m-3 sm:mr-0 sm:p-3 ${
        compact ? 'w-[72px] items-center' : 'w-[72px] items-center lg:w-56 lg:items-stretch'
      }`}
    >
      <div className="mb-4 flex items-center gap-2 px-2 pt-2 text-accent-strong">
        <GraduationCap size={26} />
        {!compact && <span className="hidden text-lg font-semibold text-ink lg:inline">Study Center</span>}
      </div>

      <nav className="flex flex-col gap-1" aria-label="Navegación principal">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = page === id
          return (
            <button
              key={id}
              onClick={() => onNavigate(id)}
              title={label}
              aria-current={active ? 'page' : undefined}
              className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                active ? 'text-accent-strong' : 'text-muted hover:text-ink'
              }`}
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

      <button
        onClick={onHelp}
        title="Atajos de teclado (?)"
        className="mt-auto flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted transition-colors hover:text-ink"
      >
        <Keyboard size={20} />
        {!compact && <span className="hidden lg:inline">Atajos</span>}
      </button>
    </aside>
  )
}
