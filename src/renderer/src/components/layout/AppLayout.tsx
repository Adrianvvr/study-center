import { lazy, Suspense, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import Sidebar from './Sidebar'
import RemindersWidget from '../reminders/RemindersWidget'
import { useSettings } from '../../context/SettingsContext'
import { NAV_ITEMS, type PageId } from '../../lib/nav'
import { useGlobalShortcuts } from '../../hooks/useGlobalShortcuts'
import { useExamAlerts } from '../../hooks/useExamAlerts'
import ExamBanner from '../reminders/ExamBanner'
import { usePomodoro } from '../../context/PomodoroContext'
import ShortcutsModal from './ShortcutsModal'
import HomePage from '../../pages/HomePage'
import RewardOverlay from '../pomodoro/RewardOverlay'

// El resto de páginas se cargan al visitarlas (las notas arrastran el parser de Markdown)
const SettingsPage = lazy(() => import('../../pages/SettingsPage'))
const NotesPage = lazy(() => import('../../pages/NotesPage'))
const MotivationPage = lazy(() => import('../../pages/MotivationPage'))
const PomodoroPage = lazy(() => import('../../pages/PomodoroPage'))
const SubjectsPage = lazy(() => import('../../pages/SubjectsPage'))

function renderPage(page: PageId, go: (p: PageId) => void): React.JSX.Element {
  switch (page) {
    case 'home':
      return <HomePage onNavigate={go} />
    case 'settings':
      return <SettingsPage />
    case 'pomodoro':
      return <PomodoroPage />
    case 'subjects':
      return <SubjectsPage />
    case 'notes':
      return <NotesPage />
    case 'motivation':
      return <MotivationPage />
  }
}

export default function AppLayout(): React.JSX.Element {
  const [page, setPage] = useState<PageId>('home')
  const [helpOpen, setHelpOpen] = useState(false)
  const { settings, update, toggleTheme } = useSettings()
  const pomo = usePomodoro()
  const layout = settings.layout
  const focus = layout === 'focus'
  const layoutBeforeFocus = useRef<typeof layout>('default')

  const setFocus = (on: boolean): void => {
    if (on) {
      if (!focus) layoutBeforeFocus.current = layout
      update({ layout: 'focus' })
    } else {
      update({
        layout: layoutBeforeFocus.current === 'focus' ? 'default' : layoutBeforeFocus.current
      })
    }
  }

  useExamAlerts()

  useGlobalShortcuts({
    togglePomodoro: () => (pomo.running ? pomo.pause() : pomo.start()),
    resetPomodoro: pomo.reset,
    skipPomodoro: pomo.skip,
    goToPage: (i) => NAV_ITEMS[i] && setPage(NAV_ITEMS[i].id),
    toggleFocus: () => setFocus(!focus),
    toggleTheme,
    toggleHelp: () => setHelpOpen((o) => !o),
    escape: () => {
      if (helpOpen) {
        setHelpOpen(false)
        return true
      }
      if (pomo.rewardVisible) {
        pomo.dismissReward()
        return true
      }
      if (focus) {
        setFocus(false)
        return true
      }
      return false
    }
  })

  return (
    <div className="relative flex h-full">
      {/* Velo para que el fondo no reste legibilidad */}
      <div className="pointer-events-none absolute inset-0 bg-bg/40" />
      {!focus && <Sidebar page={page} onNavigate={setPage} onHelp={() => setHelpOpen(true)} />}
      <main className="relative min-w-0 flex-1 overflow-y-auto p-3 sm:p-6">
        {!focus && (
          <div className="mx-auto max-w-4xl">
            <ExamBanner />
          </div>
        )}
        <AnimatePresence mode="wait">
          <motion.div
            key={page}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="mx-auto h-full max-w-4xl"
          >
            <Suspense fallback={null}>{renderPage(page, setPage)}</Suspense>
          </motion.div>
        </AnimatePresence>
        {focus && (
          <button
            onClick={() => setFocus(false)}
            className="fixed top-4 left-4 rounded-full bg-accent-soft px-3 py-1 text-xs text-accent-strong"
          >
            Salir de concentración (Esc)
          </button>
        )}
      </main>
      {!focus && <RemindersWidget />}
      <RewardOverlay />
      <ShortcutsModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  )
}
