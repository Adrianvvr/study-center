import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Undo2, X } from 'lucide-react'
import Sidebar from './Sidebar'
import RemindersWidget from '../reminders/RemindersWidget'
import { useSettings } from '../../context/SettingsContext'
import { useData } from '../../context/DataContext'
import { NAV_ITEMS, type PageId } from '../../lib/nav'
import { useGlobalShortcuts } from '../../hooks/useGlobalShortcuts'
import { useExamAlerts } from '../../hooks/useExamAlerts'
import ExamBanner from '../reminders/ExamBanner'
import { usePomodoro } from '../../context/PomodoroContext'
import ShortcutsModal from './ShortcutsModal'
import HomePage from '../../pages/HomePage'
import RewardOverlay from '../pomodoro/RewardOverlay'
import PomodoroDrawer, { FloatingPomodoroPill } from '../pomodoro/PomodoroDrawer'
import ErrorBoundary from '../ui/ErrorBoundary'
import CommandPalette, { type SubjectOpenOpts } from './CommandPalette'

// El resto de páginas se cargan bajo demanda al visitarlas
const AgendaPage = lazy(() => import('../../pages/AgendaPage'))
const SettingsPage = lazy(() => import('../../pages/SettingsPage'))
const NotesPage = lazy(() => import('../../pages/NotesPage'))
const MotivationPage = lazy(() => import('../../pages/MotivationPage'))
const PomodoroPage = lazy(() => import('../../pages/PomodoroPage'))
const SubjectsPage = lazy(() => import('../../pages/SubjectsPage'))

interface NotesNavTarget {
  seq: number
  noteId: string | null
  subjectId: string | null
}

interface SubjectsNavTarget extends SubjectOpenOpts {
  seq: number
  subjectId: string | null
}

function renderPage(
  page: PageId,
  go: (p: PageId) => void,
  notesNav: NotesNavTarget,
  subjectsNav: SubjectsNavTarget,
  openNotes: (opts?: { noteId?: string; subjectId?: string }) => void,
  openSubject: (subjectId: string, opts?: SubjectOpenOpts) => void
): React.JSX.Element {
  switch (page) {
    case 'home':
      return <HomePage onNavigate={go} onOpenSubject={openSubject} onOpenNotes={openNotes} />
    case 'agenda':
      return <AgendaPage />
    case 'settings':
      return <SettingsPage />
    case 'pomodoro':
      return <PomodoroPage />
    case 'subjects':
      return (
        <SubjectsPage
          key={subjectsNav.seq}
          initialSubjectId={subjectsNav.subjectId}
          initialTab={subjectsNav.tab}
          initialDocId={subjectsNav.docId}
          initialNoteId={subjectsNav.noteId}
          onOpenNotes={openNotes}
        />
      )
    case 'notes':
      return (
        <NotesPage
          key={notesNav.seq}
          initialNoteId={notesNav.noteId}
          initialSubjectFilter={notesNav.subjectId}
        />
      )
    case 'motivation':
      return <MotivationPage />
  }
}

export default function AppLayout(): React.JSX.Element {
  const [page, setPage] = useState<PageId>('home')
  const [notesNav, setNotesNav] = useState<NotesNavTarget>({
    seq: 0,
    noteId: null,
    subjectId: null
  })
  const [subjectsNav, setSubjectsNav] = useState<SubjectsNavTarget>({
    seq: 0,
    subjectId: null
  })
  const [helpOpen, setHelpOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [remindersOpen, setRemindersOpen] = useState(false)
  const { settings, update, toggleTheme } = useSettings()
  const { undoItem, dismissUndo } = useData()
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

  // Al cambiar de página: vuelve arriba (el scroll es del <main>, compartido entre
  // páginas) y actualiza el título de la ventana (respetando el reloj Pomodoro si está activo).
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
    const label = NAV_ITEMS.find((n) => n.id === page)?.label
    const pageTitle = label ? `${label} · Study Center` : 'Study Center'
    document.documentElement.dataset.pageTitle = pageTitle
    if (!pomo.running) {
      document.title = pageTitle
    }
  }, [page, notesNav.seq, subjectsNav.seq, pomo.running])

  const openNotes = (opts?: { noteId?: string; subjectId?: string }): void => {
    setNotesNav((prev) => ({
      seq: prev.seq + 1,
      noteId: opts?.noteId ?? null,
      subjectId: opts?.subjectId ?? null
    }))
    setPage('notes')
  }

  const openSubject = (subjectId: string, opts?: SubjectOpenOpts): void => {
    setSubjectsNav((prev) => ({ seq: prev.seq + 1, subjectId, ...opts }))
    setPage('subjects')
  }

  const navigate = (nextPage: PageId): void => {
    if (nextPage === 'pomodoro') {
      pomo.closePanel()
    } else if (nextPage === 'notes') {
      setNotesNav((prev) => ({ seq: prev.seq + 1, noteId: null, subjectId: null }))
    } else if (nextPage === 'subjects') {
      setSubjectsNav((prev) => ({ seq: prev.seq + 1, subjectId: null }))
    }
    setPage(nextPage)
  }

  const toggleReminders = (): void => {
    setRemindersOpen((o) => {
      if (!o) pomo.closePanel()
      return !o
    })
  }

  const togglePomodoroPanel = (): void => {
    if (page === 'pomodoro') return
    if (!pomo.panelOpen) setRemindersOpen(false)
    pomo.togglePanel()
  }

  useGlobalShortcuts({
    togglePomodoro: () => (pomo.running ? pomo.pause() : pomo.start()),
    resetPomodoro: pomo.reset,
    skipPomodoro: pomo.skip,
    togglePomodoroPanel,
    isPomodoroPanelOpen: () => pomo.panelOpen,
    goToPage: (i) => NAV_ITEMS[i] && navigate(NAV_ITEMS[i].id),
    toggleFocus: () => setFocus(!focus),
    toggleTheme,
    toggleHelp: () => setHelpOpen((o) => !o),
    openSearch: () => setSearchOpen(true),
    toggleReminders: () => !focus && toggleReminders(),
    escape: () => {
      if (helpOpen) {
        setHelpOpen(false)
        return true
      }
      if (pomo.panelOpen) {
        pomo.closePanel()
        return true
      }
      if (remindersOpen) {
        setRemindersOpen(false)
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
      <a
        href="#contenido"
        className="sr-only fixed top-3 left-3 z-[80] rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-bg shadow-lg focus:not-sr-only"
      >
        Saltar al contenido principal
      </a>
      {/* Velo regulable para que el fondo no reste legibilidad */}
      <div
        className="pointer-events-none absolute inset-0 bg-bg"
        style={{ opacity: 'var(--veil-opacity)' }}
      />
      {!focus && (
        <Sidebar
          page={page}
          onNavigate={navigate}
          onHelp={() => setHelpOpen(true)}
          onSearch={() => setSearchOpen(true)}
          remindersOpen={remindersOpen}
          onToggleReminders={toggleReminders}
          pomodoroOpen={pomo.panelOpen && page !== 'pomodoro'}
          onTogglePomodoroPanel={togglePomodoroPanel}
        />
      )}
      <main
        ref={mainRef}
        id="contenido"
        tabIndex={-1}
        className="relative min-w-0 flex-1 overflow-y-auto p-3 outline-none sm:p-4 lg:p-6"
      >
        {!focus && (
          <div
            className={`mx-auto ${
              page === 'agenda' ? 'max-w-7xl' : page === 'subjects' ? 'max-w-5xl' : 'max-w-4xl'
            }`}
          >
            <ExamBanner onOpenAgenda={() => navigate('agenda')} />
          </div>
        )}
        <AnimatePresence mode="wait">
          <motion.div
            key={page}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className={`mx-auto h-full ${
              page === 'agenda' ? 'max-w-7xl' : page === 'subjects' ? 'max-w-5xl' : 'max-w-4xl'
            }`}
          >
            <ErrorBoundary resetKey={page} label="esta sección">
              <Suspense
                fallback={
                  <div
                    role="status"
                    className="flex h-40 items-center justify-center text-xs text-muted"
                  >
                    Cargando…
                  </div>
                }
              >
                {renderPage(page, navigate, notesNav, subjectsNav, openNotes, openSubject)}
              </Suspense>
            </ErrorBoundary>
          </motion.div>
        </AnimatePresence>
        {focus && (
          <div className="fixed top-4 right-4 z-40 flex items-center gap-2">
            {page !== 'pomodoro' && <FloatingPomodoroPill />}
            <button
              onClick={() => setFocus(false)}
              title="Salir del modo concentración (Esc o Ctrl+Shift+F)"
              className="glass px-3 py-1.5 text-xs font-medium text-accent-strong opacity-80 shadow-xs transition-opacity hover:opacity-100 focus-visible:opacity-100"
            >
              Salir de concentración (Esc)
            </button>
          </div>
        )}
      </main>
      {!focus && <RemindersWidget open={remindersOpen} onClose={() => setRemindersOpen(false)} />}
      <PomodoroDrawer
        open={pomo.panelOpen && page !== 'pomodoro'}
        onClose={pomo.closePanel}
        onOpenFullPage={() => {
          pomo.closePanel()
          navigate('pomodoro')
        }}
      />
      <AnimatePresence>
        {undoItem && (
          <motion.div
            key={undoItem.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className="glass fixed bottom-4 left-4 z-50 flex items-center gap-3 bg-surface-strong px-4 py-2.5 text-xs shadow-xl sm:left-24"
          >
            <span className="max-w-60 truncate text-ink">Eliminado: {undoItem.label}</span>
            <button
              type="button"
              onClick={undoItem.restore}
              className="flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 font-semibold text-bg transition hover:opacity-90"
            >
              <Undo2 size={13} /> Deshacer
            </button>
            <button
              type="button"
              onClick={dismissUndo}
              aria-label="Cerrar aviso"
              className="rounded p-0.5 text-muted hover:text-ink"
            >
              <X size={13} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <RewardOverlay />
      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={navigate}
        onOpenSubject={openSubject}
        onOpenNotes={openNotes}
        onToggleReminders={toggleReminders}
        onTogglePomodoroPanel={togglePomodoroPanel}
        onToggleFocus={() => setFocus(true)}
      />
      <ShortcutsModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  )
}
