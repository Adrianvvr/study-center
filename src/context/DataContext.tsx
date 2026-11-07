import { createContext, useContext, useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import type { AgendaData, AgendaDay, Note, Reminder, StudySession, Subject } from '../shared/types'
import { usePersistedState } from '../hooks/usePersistedState'
import { normalizeSubject, subjectProgress, type FullSubject } from '../lib/subjects'
import { deleteDocsBySubject } from '../lib/pdfStore'

type SubjectPatch = Partial<Omit<Subject, 'id'>>

interface DataCtx {
  ready: boolean
  subjects: FullSubject[]
  notes: Note[]
  reminders: Reminder[]
  sessions: StudySession[]
  agenda: AgendaData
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
}

const Ctx = createContext<DataCtx | null>(null)
const now = (): string => new Date().toISOString()

export function DataProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const subj = usePersistedState('subjects', [])
  const nts = usePersistedState('notes', [], 600) // autoguardado de notas
  const rem = usePersistedState('reminders', [])
  const ses = usePersistedState('sessions', [], 100) // guardado casi inmediato
  const agd = usePersistedState('agenda', {}, 450) // autoguardado de agenda diaria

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

  const value = useMemo<DataCtx>(() => {
    const addSubject: DataCtx['addSubject'] = (name, color) => {
      const s: Subject = { id: crypto.randomUUID(), name, color, progress: 0, createdAt: now() }
      subj.setValue((l) => [...l, s])
      return s
    }
    const addNote: DataCtx['addNote'] = (subjectId, initial) => {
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
    const addReminder: DataCtx['addReminder'] = (r) => {
      const x: Reminder = { ...r, id: crypto.randomUUID(), done: false }
      rem.setValue((l) => [...l, x])
      return x
    }
    return {
      ready: subj.ready && nts.ready && rem.ready && ses.ready && agd.ready,
      subjects: normalizedSubjects,
      notes: nts.value,
      reminders: rem.value,
      sessions: ses.value,
      agenda: agd.value ?? {},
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
      deleteNote: (id) => nts.setValue((l) => l.filter((n) => n.id !== id)),
      addReminder,
      updateReminder: (id, patch) =>
        rem.setValue((l) => l.map((r) => (r.id === id ? { ...r, ...patch } : r))),
      deleteReminder: (id) => {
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
        const currentIds = normalizedSubjects.map((s) => s.id)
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
      }
    }
    // setValue es estable; solo dependemos de los valores y ready
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    normalizedSubjects,
    nts.value,
    rem.value,
    ses.value,
    agd.value,
    subj.ready,
    nts.ready,
    rem.ready,
    ses.ready,
    agd.ready
  ])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useData(): DataCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('useData debe usarse dentro de <DataProvider>')
  return c
}
