import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { AgendaData, AgendaDay, Note, Reminder, StudySession, Subject } from '../shared/types'
import { usePersistedState } from '../hooks/usePersistedState'
import { normalizeSubject, subjectProgress, type FullSubject } from '../lib/subjects'
import { getNoteDisplay } from '../lib/notes'
import { deleteDocsBySubject } from '../lib/pdfStore'

type SubjectPatch = Partial<Omit<Subject, 'id'>>

export interface UndoItem {
  id: number
  label: string
  restore: () => void
}

export interface DataActions {
  addSession: (s: Omit<StudySession, 'id'>) => void
  addSubject: (name: string, color: string) => Subject
  /** Acepta un parche o una función (para editar listas internas sin pisar cambios) */
  updateSubject: (id: string, patch: SubjectPatch | ((s: FullSubject) => SubjectPatch)) => void
  deleteSubject: (id: string) => void
  addNote: (
    subjectId: string | null,
    initial?: Partial<Pick<Note, 'title' | 'content' | 'contentHtml' | 'pinned'>>
  ) => Note
  updateNote: (
    id: string,
    patch: Partial<Pick<Note, 'title' | 'content' | 'contentHtml' | 'subjectId' | 'pinned'>>
  ) => void
  deleteNote: (id: string) => void
  addReminder: (r: Omit<Reminder, 'id' | 'done'>) => Reminder
  updateReminder: (id: string, patch: Partial<Omit<Reminder, 'id'>>) => void
  deleteReminder: (id: string) => void
  updateAgendaDay: (
    date: string,
    patch: Partial<AgendaDay> | ((prev: AgendaDay) => Partial<AgendaDay>)
  ) => void
  /** Limpia todas las asignaturas (y opcionalmente notas/exámenes/agenda) para empezar un nuevo curso */
  resetForNewCourse: (opts?: {
    deleteSubjectNotes?: boolean
    deleteReminders?: boolean
    resetHistoryAndAgenda?: boolean
  }) => void
  /** Restaura una copia de seguridad completa en caliente */
  restoreBackupData: (data: {
    subjects?: Subject[]
    notes?: Note[]
    reminders?: Reminder[]
    sessions?: StudySession[]
    agenda?: AgendaData
  }) => void
}

interface DataCtx extends DataActions {
  ready: boolean
  subjects: FullSubject[]
  notes: Note[]
  reminders: Reminder[]
  sessions: StudySession[]
  agenda: AgendaData
  /** Último elemento eliminado que se puede deshacer durante unos segundos */
  undoItem: UndoItem | null
  dismissUndo: () => void
}

interface UndoCtxValue {
  undoItem: UndoItem | null
  dismissUndo: () => void
}

const Ctx = createContext<DataCtx | null>(null)
const ReadyCtx = createContext<boolean>(false)
const SubjectsCtx = createContext<FullSubject[]>([])
const NotesCtx = createContext<Note[]>([])
const RemindersCtx = createContext<Reminder[]>([])
const SessionsCtx = createContext<StudySession[]>([])
const AgendaCtx = createContext<AgendaData>({})
const UndoCtx = createContext<UndoCtxValue>({ undoItem: null, dismissUndo: () => {} })
const ActionsCtx = createContext<DataActions | null>(null)

const now = (): string => new Date().toISOString()

export function DataProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const subj = usePersistedState('subjects', [])
  const nts = usePersistedState('notes', [], 600) // autoguardado de notas
  const rem = usePersistedState('reminders', [])
  const ses = usePersistedState('sessions', [], 100) // guardado casi inmediato
  const agd = usePersistedState('agenda', {}, 450) // autoguardado de agenda diaria

  const [undoItem, setUndoItem] = useState<UndoItem | null>(null)
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const dismissUndo = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    setUndoItem(null)
  }, [])

  const pushUndo = useCallback((label: string, restoreFn: () => void) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current)
    const id = Date.now()
    setUndoItem({
      id,
      label,
      restore: () => {
        restoreFn()
        if (undoTimerRef.current) {
          clearTimeout(undoTimerRef.current)
          undoTimerRef.current = null
        }
        setUndoItem(null)
      }
    })
    undoTimerRef.current = setTimeout(() => {
      setUndoItem((cur) => (cur?.id === id ? null : cur))
      undoTimerRef.current = null
    }, 6500)
  }, [])

  // Unificación: las antiguas «notas rápidas» de cada asignatura pasan a ser notas normales
  const migrated = useRef(false)
  useEffect(() => {
    if (migrated.current || !subj.ready || !nts.ready) return
    migrated.current = true
    const legacy = subj.value.flatMap((s) => (s.quickNotes ?? []).map((q) => ({ s, q })))
    if (!legacy.length) return
    nts.setValue((l) => [
      ...legacy.map(({ s, q }) => ({
        id: q.id,
        subjectId: s.id,
        title: '',
        content: q.text,
        createdAt: q.createdAt,
        updatedAt: q.createdAt
      })),
      ...l
    ])
    subj.setValue((l) => l.map((s) => (s.quickNotes?.length ? { ...s, quickNotes: [] } : s)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subj.ready, nts.ready])

  const normalizedSubjects = useMemo(() => subj.value.map(normalizeSubject), [subj.value])
  const ready = subj.ready && nts.ready && rem.ready && ses.ready && agd.ready
  const agendaValue = useMemo(() => agd.value ?? {}, [agd.value])

  // Refs actualizadas para que `actions` mantenga identidad estable siempre
  const notesRef = useRef(nts.value)
  const remindersRef = useRef(rem.value)
  const subjectsRef = useRef(normalizedSubjects)
  useEffect(() => {
    notesRef.current = nts.value
    remindersRef.current = rem.value
    subjectsRef.current = normalizedSubjects
  }, [nts.value, rem.value, normalizedSubjects])

  const actions = useMemo<DataActions>(() => {
    const addSubject: DataActions['addSubject'] = (name, color) => {
      const s: Subject = { id: crypto.randomUUID(), name, color, progress: 0, createdAt: now() }
      subj.setValue((l) => [...l, s])
      return s
    }
    const addNote: DataActions['addNote'] = (subjectId, initial) => {
      const n: Note = {
        id: crypto.randomUUID(),
        subjectId,
        title: initial?.title ?? '',
        content: initial?.content ?? '',
        contentHtml: initial?.contentHtml,
        pinned: initial?.pinned ?? false,
        createdAt: now(),
        updatedAt: now()
      }
      nts.setValue((l) => [n, ...l])
      return n
    }
    const addReminder: DataActions['addReminder'] = (r) => {
      const x: Reminder = { ...r, id: crypto.randomUUID(), done: false }
      rem.setValue((l) => [...l, x])
      return x
    }
    return {
      addSession: (s) => ses.setValue((l) => [...l, { ...s, id: crypto.randomUUID() }]),
      addSubject,
      updateSubject: (id, patch) =>
        subj.setValue((l) =>
          l.map((s) => {
            if (s.id !== id) return s
            const p = typeof patch === 'function' ? patch(normalizeSubject(s)) : patch
            const updated = { ...s, ...p }
            if ('topics' in p || 'targetVueltas' in p) {
              updated.progress = subjectProgress(updated)
            }
            return updated
          })
        ),
      deleteSubject: (id) => {
        subj.setValue((l) => l.filter((s) => s.id !== id))
        // Los PDFs y sus anotaciones (IndexedDB) se eliminan con la asignatura
        void deleteDocsBySubject(id).catch(() => undefined)
        // Las notas no se pierden: quedan sin asignatura
        nts.setValue((l) =>
          l.some((n) => n.subjectId === id)
            ? l.map((n) => (n.subjectId === id ? { ...n, subjectId: null } : n))
            : l
        )
        // El historial de estudio también se conserva
        ses.setValue((l) =>
          l.some((x) => x.subjectId === id)
            ? l.map((x) => (x.subjectId === id ? { ...x, subjectId: null } : x))
            : l
        )
        // Recordatorios y exámenes se mantienen, desvinculados
        rem.setValue((l) =>
          l.some((r) => r.subjectId === id)
            ? l.map((r) => (r.subjectId === id ? { ...r, subjectId: null } : r))
            : l
        )
      },
      addNote,
      updateNote: (id, patch) =>
        nts.setValue((l) => l.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: now() } : n))),
      deleteNote: (id) => {
        const target = notesRef.current.find((n) => n.id === id)
        nts.setValue((l) => l.filter((n) => n.id !== id))
        if (target) {
          const { heading } = getNoteDisplay(target)
          pushUndo(`Nota «${heading}»`, () => {
            nts.setValue((l) => (l.some((x) => x.id === target.id) ? l : [target, ...l]))
          })
        }
      },
      addReminder,
      updateReminder: (id, patch) =>
        rem.setValue((l) => l.map((r) => (r.id === id ? { ...r, ...patch } : r))),
      deleteReminder: (id) => {
        const target = remindersRef.current.find((r) => r.id === id)
        rem.setValue((l) => l.filter((r) => r.id !== id))
        // Los simulacros de ese examen pasan a ser práctica general
        subj.setValue((l) =>
          l.some((s) => s.practice?.some((p) => p.examId === id))
            ? l.map((s) => ({
                ...s,
                practice: s.practice?.map((p) => (p.examId === id ? { ...p, examId: null } : p))
              }))
            : l
        )
        if (target) {
          pushUndo(`Recordatorio «${target.title}»`, () => {
            rem.setValue((l) => (l.some((x) => x.id === target.id) ? l : [...l, target]))
          })
        }
      },
      updateAgendaDay: (date, patch) => {
        agd.setValue((prev) => {
          const cur: AgendaDay = prev?.[date] ?? { text: '', tasks: [] }
          const resolved = typeof patch === 'function' ? patch(cur) : patch
          const nextDay: AgendaDay = {
            ...cur,
            ...resolved,
            updatedAt: now()
          }
          const hasText = nextDay.text.trim().length > 0
          const hasTasks = (nextDay.tasks?.length ?? 0) > 0
          const copy = { ...(prev ?? {}) }
          if (!hasText && !hasTasks) {
            delete copy[date]
          } else {
            copy[date] = nextDay
          }
          return copy
        })
      },
      resetForNewCourse: (opts) => {
        const currentIds = subjectsRef.current.map((s) => s.id)
        for (const id of currentIds) {
          void deleteDocsBySubject(id).catch(() => undefined)
          try {
            localStorage.removeItem(`study-center:pdf-active:${id}`)
          } catch {
            /* ignore */
          }
        }
        subj.setValue([])

        if (opts?.deleteSubjectNotes) {
          nts.setValue((l) => l.filter((n) => !n.subjectId))
        } else {
          nts.setValue((l) => l.map((n) => (n.subjectId ? { ...n, subjectId: null } : n)))
        }

        if (opts?.deleteReminders) {
          rem.setValue([])
        } else {
          rem.setValue((l) => l.map((r) => (r.subjectId ? { ...r, subjectId: null } : r)))
        }

        if (opts?.resetHistoryAndAgenda) {
          ses.setValue([])
          agd.setValue({})
        } else {
          ses.setValue((l) => l.map((x) => (x.subjectId ? { ...x, subjectId: null } : x)))
        }
      },
      restoreBackupData: (data) => {
        if (Array.isArray(data.subjects)) subj.setValue(data.subjects)
        if (Array.isArray(data.notes)) nts.setValue(data.notes)
        if (Array.isArray(data.reminders)) rem.setValue(data.reminders)
        if (Array.isArray(data.sessions)) ses.setValue(data.sessions)
        if (data.agenda && typeof data.agenda === 'object') agd.setValue(data.agenda)
      }
    }
    // setValue y pushUndo son estables
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pushUndo])

  const undoValue = useMemo<UndoCtxValue>(
    () => ({ undoItem, dismissUndo }),
    [undoItem, dismissUndo]
  )

  const value = useMemo<DataCtx>(
    () => ({
      ready,
      subjects: normalizedSubjects,
      notes: nts.value,
      reminders: rem.value,
      sessions: ses.value,
      agenda: agendaValue,
      undoItem,
      dismissUndo,
      ...actions
    }),
    [
      ready,
      normalizedSubjects,
      nts.value,
      rem.value,
      ses.value,
      agendaValue,
      undoItem,
      dismissUndo,
      actions
    ]
  )

  return (
    <ActionsCtx.Provider value={actions}>
      <ReadyCtx.Provider value={ready}>
        <SubjectsCtx.Provider value={normalizedSubjects}>
          <NotesCtx.Provider value={nts.value}>
            <RemindersCtx.Provider value={rem.value}>
              <SessionsCtx.Provider value={ses.value}>
                <AgendaCtx.Provider value={agendaValue}>
                  <UndoCtx.Provider value={undoValue}>
                    <Ctx.Provider value={value}>{children}</Ctx.Provider>
                  </UndoCtx.Provider>
                </AgendaCtx.Provider>
              </SessionsCtx.Provider>
            </RemindersCtx.Provider>
          </NotesCtx.Provider>
        </SubjectsCtx.Provider>
      </ReadyCtx.Provider>
    </ActionsCtx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useData(): DataCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('useData debe usarse dentro de <DataProvider>')
  return c
}

// eslint-disable-next-line react-refresh/only-export-components
export function useDataReady(): boolean {
  return useContext(ReadyCtx)
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSubjects(): FullSubject[] {
  return useContext(SubjectsCtx)
}

// eslint-disable-next-line react-refresh/only-export-components
export function useNotes(): Note[] {
  return useContext(NotesCtx)
}

// eslint-disable-next-line react-refresh/only-export-components
export function useReminders(): Reminder[] {
  return useContext(RemindersCtx)
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSessions(): StudySession[] {
  return useContext(SessionsCtx)
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAgenda(): AgendaData {
  return useContext(AgendaCtx)
}

// eslint-disable-next-line react-refresh/only-export-components
export function useUndo(): UndoCtxValue {
  return useContext(UndoCtx)
}

// eslint-disable-next-line react-refresh/only-export-components
export function useDataActions(): DataActions {
  const c = useContext(ActionsCtx)
  if (!c) throw new Error('useDataActions debe usarse dentro de <DataProvider>')
  return c
}
