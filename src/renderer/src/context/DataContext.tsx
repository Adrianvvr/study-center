import { createContext, useContext, useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import type { Note, Reminder, StudySession, Subject } from '../../../shared/types'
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
  addSession: (s: Omit<StudySession, 'id'>) => void
  addSubject: (name: string, color: string) => Subject
  /** Acepta un parche o una función (para editar listas internas sin pisar cambios) */
  updateSubject: (id: string, patch: SubjectPatch | ((s: FullSubject) => SubjectPatch)) => void
  deleteSubject: (id: string) => void
  addNote: (subjectId: string | null) => Note
  updateNote: (id: string, patch: Partial<Pick<Note, 'title' | 'content' | 'subjectId'>>) => void
  deleteNote: (id: string) => void
  addReminder: (r: Omit<Reminder, 'id' | 'done'>) => Reminder
  updateReminder: (id: string, patch: Partial<Omit<Reminder, 'id'>>) => void
  deleteReminder: (id: string) => void
}

const Ctx = createContext<DataCtx | null>(null)
const now = (): string => new Date().toISOString()

export function DataProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const subj = usePersistedState('subjects', [])
  const nts = usePersistedState('notes', [], 600) // autoguardado de notas
  const rem = usePersistedState('reminders', [])
  const ses = usePersistedState('sessions', [], 100) // guardado casi inmediato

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
        title: q.text.split('\n')[0].slice(0, 60),
        content: q.text,
        createdAt: q.createdAt,
        updatedAt: q.createdAt
      })),
      ...l
    ])
    subj.setValue((l) => l.map((s) => (s.quickNotes?.length ? { ...s, quickNotes: [] } : s)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subj.ready, nts.ready])

  const value = useMemo<DataCtx>(() => {
    const addSubject: DataCtx['addSubject'] = (name, color) => {
      const s: Subject = { id: crypto.randomUUID(), name, color, progress: 0, createdAt: now() }
      subj.setValue((l) => [...l, s])
      return s
    }
    const addNote: DataCtx['addNote'] = (subjectId) => {
      const n: Note = {
        id: crypto.randomUUID(),
        subjectId,
        title: 'Nueva nota',
        content: '',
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
      ready: subj.ready && nts.ready && rem.ready && ses.ready,
      subjects: subj.value.map(normalizeSubject),
      notes: nts.value,
      reminders: rem.value,
      sessions: ses.value,
      addSession: (s) => ses.setValue((l) => [...l, { ...s, id: crypto.randomUUID() }]),
      addSubject,
      updateSubject: (id, patch) =>
        subj.setValue((l) =>
          l.map((s) => {
            if (s.id !== id) return s
            const p = typeof patch === 'function' ? patch(normalizeSubject(s)) : patch
            const updated = { ...s, ...p }
            if ('topics' in p) {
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
        nts.setValue((l) => l.map((n) => (n.subjectId === id ? { ...n, subjectId: null } : n)))
        // El historial de estudio también se conserva
        ses.setValue((l) => l.map((x) => (x.subjectId === id ? { ...x, subjectId: null } : x)))
        // Recordatorios y exámenes se mantienen, desvinculados
        rem.setValue((l) => l.map((r) => (r.subjectId === id ? { ...r, subjectId: null } : r)))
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
      }
    }
    // setValue es estable; solo dependemos de los valores y ready
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subj.value, nts.value, rem.value, ses.value, subj.ready, nts.ready, rem.ready, ses.ready])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useData(): DataCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('useData debe usarse dentro de <DataProvider>')
  return c
}
