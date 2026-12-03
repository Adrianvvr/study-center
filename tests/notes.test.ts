// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { countWords, getNoteDisplay, sanitizeNoteHtml, sortNotes } from '../src/lib/notes'
import type { Note } from '../src/shared/types'

describe('src/lib/notes', () => {
  it('calcula encabezado y vista previa evitando duplicaciones', () => {
    expect(getNoteDisplay({ title: 'Tema 1', content: 'Resumen\nDetalle' })).toEqual({
      heading: 'Tema 1',
      preview: 'Resumen · Detalle',
      isUntitled: false
    })

    expect(getNoteDisplay({ title: '', content: '**Primera** línea\n- Segunda' })).toEqual({
      heading: 'Primera línea',
      preview: 'Segunda',
      isUntitled: false
    })

    expect(getNoteDisplay({ title: 'Apunte rápido', content: 'Apunte rápido' })).toEqual({
      heading: 'Apunte rápido',
      preview: '',
      isUntitled: false
    })

    expect(getNoteDisplay({ title: '', content: '' })).toEqual({
      heading: 'Sin título',
      preview: '',
      isUntitled: true
    })
  })

  it('cuenta palabras y ordena notas fijadas primero y más recientes después', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('   hola   mundo\nadiós  ')).toBe(3)

    const notes: Note[] = [
      {
        id: '1',
        subjectId: null,
        title: 'Antigua',
        content: '',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
      },
      {
        id: '2',
        subjectId: null,
        title: 'Fijada vieja',
        content: '',
        pinned: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-02T00:00:00Z'
      },
      {
        id: '3',
        subjectId: null,
        title: 'Reciente',
        content: '',
        createdAt: '2026-01-05T00:00:00Z',
        updatedAt: '2026-01-05T00:00:00Z'
      }
    ]
    expect(sortNotes(notes).map((n) => n.id)).toEqual(['2', '3', '1'])
  })

  it('sanitiza HTML eliminando scripts y estilos mientras conserva formato permitido', () => {
    const dirty =
      '<h1 style="color:red">Título</h1><p>Hola <b onclick="x()">negrita</b> <i>cursiva</i></p><script>alert(1)</script><ul><li>Uno</li></ul>'
    const clean = sanitizeNoteHtml(dirty)
    expect(clean).toBe(
      '<h2>Título</h2><p>Hola <strong>negrita</strong> <em>cursiva</em></p><ul><li>Uno</li></ul>'
    )
    expect(sanitizeNoteHtml('<div><br></div>')).toBe('')
  })
})
