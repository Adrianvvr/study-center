// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  buildPdfStoragePath,
  computeCollectionDiff,
  loadOutbox,
  mapAgendaToRow,
  mapNoteToRow,
  mapPdfDocToRow,
  mapRowToAgendaEntry,
  mapRowToNote,
  mapRowToPdfDoc,
  mapRowToSubject,
  mapSubjectToRow,
  sanitizeSettingsForCloud,
  saveOutbox,
  type OutboxOp
} from '../src/lib/cloudSync'
import { DEFAULT_SETTINGS, type Note, type PdfDocMeta, type Subject } from '../src/shared/types'

describe('src/lib/cloudSync', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('calcula diffs por fila (solo altas, cambios y bajas)', () => {
    const prev = [
      { id: '1', name: 'A' },
      { id: '2', name: 'B' },
      { id: '3', name: 'C' }
    ]
    const next = [
      { id: '1', name: 'A' }, // intacto
      { id: '2', name: 'B editado' }, // modificado
      { id: '4', name: 'D' } // nuevo
    ]
    const diff = computeCollectionDiff(prev, next, (x) => x.id)
    expect(diff.upserts).toEqual([
      { id: '2', name: 'B editado' },
      { id: '4', name: 'D' }
    ])
    expect(diff.deletes).toEqual(['3'])
  })

  it('realiza round-trip en mapeadores Subject, Note y Agenda', () => {
    const subject: Subject = {
      id: 'sub-1',
      name: 'Anatomía',
      color: '#b8a4f0',
      progress: 50,
      targetVueltas: 2,
      topics: [{ id: 't1', title: 'Tema 1', reviews: 1 }],
      createdAt: '2026-12-01T10:00:00.000Z'
    }
    const backSubject = mapRowToSubject(mapSubjectToRow('u1', subject))
    expect(backSubject.id).toBe('sub-1')
    expect(backSubject.targetVueltas).toBe(2)
    expect(backSubject.topics).toHaveLength(1)

    const note: Note = {
      id: 'n1',
      subjectId: 'sub-1',
      title: 'Título',
      content: 'Contenido',
      pinned: true,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-02T10:00:00.000Z'
    }
    const backNote = mapRowToNote(mapNoteToRow('u1', note))
    expect(backNote).toEqual(note)

    const [iso, day] = mapRowToAgendaEntry(
      mapAgendaToRow('u1', '2026-12-15', {
        text: 'Repasar',
        tasks: [{ id: 'k1', text: 'Test', done: false }],
        updatedAt: '2026-12-15T09:00:00.000Z'
      })
    )
    expect(iso).toBe('2026-12-15')
    expect(day.text).toBe('Repasar')
    expect(day.tasks).toHaveLength(1)
  })

  it('recorta fondos base64 gigantes al subir settings a la nube', () => {
    const huge = 'data:image/jpeg;base64,' + 'A'.repeat(300_000)
    const sanitized = sanitizeSettingsForCloud({ ...DEFAULT_SETTINGS, wallpaper: huge })
    expect(sanitized.wallpaper).toBeNull()
  })

  it('persiste y limpia la cola offline (outbox) por usuario', () => {
    const ops: OutboxOp[] = [
      { kind: 'delete', table: 'notes', keyCol: 'id', keys: ['n1'] }
    ]
    saveOutbox('user-a', ops)
    expect(loadOutbox('user-a')).toEqual(ops)
    expect(loadOutbox('user-b')).toEqual([])

    saveOutbox('user-a', [])
    expect(loadOutbox('user-a')).toEqual([])
  })

  it('conserva storagePath <-> storage_path y construye la ruta en Supabase Storage', () => {
    const path = buildPdfStoragePath('user-1', 'doc-99')
    expect(path).toBe('user-1/doc-99.pdf')

    const doc: PdfDocMeta = {
      id: 'doc-99',
      subjectId: 'sub-1',
      name: 'Tema1.pdf',
      path: 'C:/apuntes/Tema1.pdf',
      storagePath: path,
      size: 12345,
      pages: 14,
      addedAt: '2026-12-15T10:00:00.000Z'
    }
    const row = mapPdfDocToRow('user-1', doc)
    expect(row.storage_path).toBe('user-1/doc-99.pdf')

    const roundTrip = mapRowToPdfDoc(row)
    expect(roundTrip).toEqual(doc)
  })
})
