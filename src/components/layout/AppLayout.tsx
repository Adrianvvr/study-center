import { memo, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { Undo2, X } from 'lucide-react'
import Sidebar, { MobileBottomNav, MobileTopBar } from './Sidebar'
import RemindersWidget from '../reminders/RemindersWidget'
import { useSettings } from '../../context/SettingsContext'
import { useUndo } from '../../context/DataContext'
import { NAV_ITEMS, type PageId } from '../../lib/nav'
import { preloadableLazy } from '../../lib/preloadableLazy'
import { dispatchBack, useBackHandler } from '../../lib/backHandler'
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

// Páginas perezosas con salto síncrono cuando ya están precargadas (0 ms de Suspense)
const AgendaLazy = preloadableLazy(() => import('../../pages/AgendaPage'))
const SettingsLazy = preloadableLazy(() => import('../../pages/SettingsPage'))
const NotesLazy = preloadableLazy(() => import('../../pages/NotesPage'))
const MotivationLazy = preloadableLazy(() => import('../../pages/MotivationPage'))
const PomodoroLazy = preloadableLazy(() => import('../../pages/PomodoroPage'))
const SubjectsLazy = preloadableLazy(() => import('../../pages/SubjectsPage'))

const AgendaPage = AgendaLazy.Component
const SettingsPage = SettingsLazy.Component
const NotesPage = NotesLazy.Component
const MotivationPage = MotivationLazy.Component
const PomodoroPage = PomodoroLazy.Component
const SubjectsPage = SubjectsLazy.Component

const PAGE_PRELOADERS: Partial<Record<PageId, () => Promise<void>>> = {
  agenda: AgendaLazy.preload,
  subjects: SubjectsLazy.preload,
  notes: NotesLazy.preload,
  pomodoro: PomodoroLazy.preload,
  motivation: MotivationLazy.preload,
  settings: SettingsLazy.preload
}

function preloadPage(id: PageId): void {
  const fn = PAGE_PRELOADERS[id]
  if (fn) void fn().catch(() => {})
}

interface NotesNavTarget {
  seq: number
  noteId: string | null
  subjectId: string | null
}

interface SubjectsNavTarget extends SubjectOpenOpts {
  seq: number
  subjectId: string | null
}

const UndoToast = memo(function UndoToast(): React.JSX.Element {
  const { undoItem, dismissUndo } = useUndo()
  return (
    <AnimatePresence>
      {undoItem && (
        <motion.div
          key={undoItem.id}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          className="glass fixed right-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] left-3 z-50 flex items-center justify-between gap-3 bg-surface-strong px-4 py-2.5 text-xs shadow-xl sm:right-auto sm:bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:left-24 sm:justify-start"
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
  )
})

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
  const pomo = usePomodoro()
  const layout = settings.layout
  const focus = layout === 'focus'
  const layoutBeforeFocus = useRef<typeof layout>('default')
  const { closePanel, togglePanel } = pomo
  const pageRef = useRef(page)
  const panelOpenRef = useRef(pomo.panelOpen)
  useEffect(() => {
    pageRef.current = page
    panelOpenRef.current = pomo.panelOpen
  }, [page, pomo.panelOpen])

  // Precarga silenciosa de las páginas perezosas justo tras el primer pintado
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      preloadPage('agenda')
      preloadPage('subjects')
      preloadPage('notes')
      preloadPage('pomodoro')
      preloadPage('motivation')
      preloadPage('settings')
    })
    return () => cancelAnimationFrame(raf)
  }, [])

  const setFocus = useCallback(
    (on: boolean): void => {
      if (on) {
        if (!focus) layoutBeforeFocus.current = layout
        update({ layout: 'focus' })
      } else {
        update({
          layout: layoutBeforeFocus.current === 'focus' ? 'default' : layoutBeforeFocus.current
        })
      }
    },
    [focus, layout, update]
  )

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

  const openNotes = useCallback((opts?: { noteId?: string; subjectId?: string }): void => {
    preloadPage('notes')
    setNotesNav((prev) => ({
      seq: prev.seq + 1,
      noteId: opts?.noteId ?? null,
      subjectId: opts?.subjectId ?? null
    }))
    setPage('notes')
  }, [])

  const openSubject = useCallback((subjectId: string, opts?: SubjectOpenOpts): void => {
    preloadPage('subjects')
    setSubjectsNav((prev) => ({ seq: prev.seq + 1, subjectId, ...opts }))
    setPage('subjects')
  }, [])

  const navigate = useCallback(
    (nextPage: PageId): void => {
      preloadPage(nextPage)
      if (nextPage === 'pomodoro') {
        closePanel()
      } else if (nextPage === 'notes') {
        setNotesNav((prev) => ({ seq: prev.seq + 1, noteId: null, subjectId: null }))
      } else if (nextPage === 'subjects') {
        setSubjectsNav((prev) => ({ seq: prev.seq + 1, subjectId: null }))
      }
      setPage(nextPage)
    },
    [closePanel]
  )

  const toggleReminders = useCallback((): void => {
    setRemindersOpen((o) => {
      if (!o) closePanel()
      return !o
    })
  }, [closePanel])

  const togglePomodoroPanel = useCallback((): void => {
    if (pageRef.current === 'pomodoro') return
    if (!panelOpenRef.current) setRemindersOpen(false)
    togglePanel()
  }, [togglePanel])

  const openHelp = useCallback(() => setHelpOpen(true), [])
  const closeHelp = useCallback(() => setHelpOpen(false), [])
  const openSearch = useCallback(() => setSearchOpen(true), [])
  const closeSearch = useCallback(() => setSearchOpen(false), [])
  const closeReminders = useCallback(() => setRemindersOpen(false), [])
  const openAgenda = useCallback(() => navigate('agenda'), [navigate])
  const enterFocus = useCallback(() => setFocus(true), [setFocus])
  const openPomodoroFullPage = useCallback(() => {
    closePanel()
    navigate('pomodoro')
  }, [closePanel, navigate])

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
    openSearch,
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

  useBackHandler(true, () => {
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
    if (page !== 'home') {
      navigate('home')
      return true
    }
    return false
  })

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let cancelled = false
    let removeListener: (() => void) | undefined
    void CapApp.addListener('backButton', () => {
      if (!dispatchBack()) {
        void CapApp.exitApp()
      }
    }).then((handle) => {
      if (cancelled) {
        void handle.remove()
      } else {
        removeListener = () => {
          void handle.remove()
        }
      }
    })
    return () => {
      cancelled = true
      removeListener?.()
    }
  }, [])

  const maxWidthClass =
    page === 'agenda'
      ? 'max-w-[1440px]'
      : page === 'subjects' || page === 'notes' || page === 'home'
        ? 'max-w-6xl'
        : 'max-w-5xl'

  return (
    <div className="relative flex h-full flex-col sm:flex-row">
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
        <>
          <MobileTopBar
            page={page}
            onSearch={openSearch}
            remindersOpen={remindersOpen}
            onToggleReminders={toggleReminders}
            pomodoroOpen={pomo.panelOpen && page !== 'pomodoro'}
            onTogglePomodoroPanel={togglePomodoroPanel}
          />
          <Sidebar
            page={page}
            onNavigate={navigate}
            onPreloadPage={preloadPage}
            onHelp={openHelp}
            onSearch={openSearch}
            remindersOpen={remindersOpen}
            onToggleReminders={toggleReminders}
            pomodoroOpen={pomo.panelOpen && page !== 'pomodoro'}
            onTogglePomodoroPanel={togglePomodoroPanel}
          />
        </>
      )}
      <main
        ref={mainRef}
        id="contenido"
        tabIndex={-1}
        className={`relative min-h-0 min-w-0 flex-1 overflow-y-auto px-2.5 outline-none sm:p-4 lg:p-6 ${
          page === 'notes' ? 'flex flex-col ' : ''
        }${focus ? 'pt-13 pb-2 sm:pt-4 lg:pt-6' : 'py-2'}`}
      >
        {!focus && (
          <div className={`mx-auto w-full shrink-0 ${maxWidthClass}`}>
            <ExamBanner onOpenAgenda={openAgenda} />
          </div>
        )}
        <AnimatePresence mode="wait">
          <motion.div
            key={page}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className={`mx-auto w-full ${maxWidthClass} ${page === 'notes' ? 'min-h-0 flex-1' : 'h-full'}`}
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
          <div className="fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] right-[calc(0.75rem+env(safe-area-inset-right,0px))] z-40 flex items-center gap-2">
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
      {!focus && (
        <MobileBottomNav page={page} onNavigate={navigate} onPreloadPage={preloadPage} />
      )}
      {!focus && <RemindersWidget open={remindersOpen} onClose={closeReminders} />}
      <PomodoroDrawer
        open={pomo.panelOpen && page !== 'pomodoro'}
        onClose={pomo.closePanel}
        onOpenFullPage={openPomodoroFullPage}
      />
      <UndoToast />
      <RewardOverlay />
      <CommandPalette
        open={searchOpen}
        onClose={closeSearch}
        onNavigate={navigate}
        onOpenSubject={openSubject}
        onOpenNotes={openNotes}
        onToggleReminders={toggleReminders}
        onTogglePomodoroPanel={togglePomodoroPanel}
        onToggleFocus={enterFocus}
      />
      <ShortcutsModal open={helpOpen} onClose={closeHelp} />
    </div>
  )
}
