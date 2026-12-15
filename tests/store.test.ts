import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'fs'
import * as os from 'os'
import { join } from 'path'
import { DEFAULTS, DEFAULT_SETTINGS } from '../src/shared/types'

vi.mock('electron', () => ({
  app: {
    getPath: () => process.env.SC_TEST_USERDATA!
  }
}))

type StoreModule = typeof import('../electron/main/store')

describe('electron/main/store', () => {
  let testDir: string
  let store: StoreModule

  beforeEach(async () => {
    testDir = fs.mkdtempSync(join(os.tmpdir(), 'sc-'))
    process.env.SC_TEST_USERDATA = testDir
    vi.resetModules()
    store = await import('../electron/main/store')
  })

  afterEach(() => {
    fs.rmSync(testDir, { recursive: true, force: true })
  })

  it('devuelve defaults cuando no existe archivo sin compartir referencia con DEFAULTS', async () => {
    const notes = await store.readStore('notes')
    expect(notes).toEqual([])
    expect(notes).not.toBe(DEFAULTS.notes)

    const settings = await store.readStore('settings')
    expect(settings).toEqual(DEFAULT_SETTINGS)
    expect(settings).not.toBe(DEFAULTS.settings)
    settings.pomodoro.studyMinutes = 99
    expect(DEFAULT_SETTINGS.pomodoro.studyMinutes).toBe(25)
  })

  it('realiza round-trip writeStore y readStore', async () => {
    const payload = [
      {
        id: 'n1',
        subjectId: null,
        title: 'Tema 1',
        content: 'Apuntes',
        createdAt: '2026-01-10T10:00:00.000Z',
        updatedAt: '2026-01-10T10:00:00.000Z'
      }
    ]
    await store.writeStore('notes', payload)
    const readBack = await store.readStore('notes')
    expect(readBack).toEqual(payload)
  })

  it('mezcla settings parciales en disco con DEFAULT_SETTINGS', async () => {
    fs.mkdirSync(store.dataDir(), { recursive: true })
    fs.writeFileSync(
      join(store.dataDir(), 'settings.json'),
      JSON.stringify({ theme: 'light', userName: 'Adrián' }),
      'utf-8'
    )

    const settings = await store.readStore('settings')
    expect(settings.theme).toBe('light')
    expect(settings.userName).toBe('Adrián')
    expect(settings.pomodoro).toEqual(DEFAULT_SETTINGS.pomodoro)
    expect(settings.examAlerts).toEqual(DEFAULT_SETTINGS.examAlerts)
  })

  it('respalda JSON corrupto como .corrupt-* y devuelve defaults', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    fs.mkdirSync(store.dataDir(), { recursive: true })
    fs.writeFileSync(join(store.dataDir(), 'settings.json'), '{not valid json', 'utf-8')

    const settings = await store.readStore('settings')
    expect(settings).toEqual(DEFAULT_SETTINGS)

    const files = fs.readdirSync(store.dataDir())
    expect(files.some((f) => f.startsWith('settings.json.corrupt-'))).toBe(true)
    expect(errSpy).toHaveBeenCalled()
  })

  it('serializa 20 escrituras concurrentes conservando el último valor sin dejar .tmp', async () => {
    const writes = Array.from({ length: 20 }, (_, i) =>
      store.writeStore('reminders', [
        {
          id: `r-${i}`,
          title: `Recordatorio ${i}`,
          date: '2026-01-20',
          isExam: false,
          done: false
        }
      ])
    )
    await Promise.all(writes)

    const raw = fs.readFileSync(join(store.dataDir(), 'reminders.json'), 'utf-8')
    const parsed = JSON.parse(raw)
    expect(parsed).toHaveLength(1)
    expect(parsed[0].id).toBe('r-19')

    const files = fs.readdirSync(store.dataDir())
    expect(files.some((f) => f.endsWith('.tmp'))).toBe(false)
  })

  it('writeStoreSync devuelve true y persiste en disco', async () => {
    const ok = store.writeStoreSync('agenda', {
      '2026-01-10': { text: 'Repasar tema 3' }
    })
    expect(ok).toBe(true)

    const readBack = await store.readStore('agenda')
    expect(readBack['2026-01-10']?.text).toBe('Repasar tema 3')
  })

  it('isStoreKey valida solo claves del esquema', () => {
    expect(store.isStoreKey('settings')).toBe(true)
    expect(store.isStoreKey('notes')).toBe(true)
    expect(store.isStoreKey('agenda')).toBe(true)
    expect(store.isStoreKey('unknown')).toBe(false)
    expect(store.isStoreKey(123)).toBe(false)
    expect(store.isStoreKey(null)).toBe(false)
  })

  it('aísla datos entre cuentas distintas y migra datos previos a la primera cuenta', async () => {
    await store.writeStore('notes', [
      {
        id: 'legacy-1',
        subjectId: null,
        title: 'Previa',
        content: 'Dato antiguo',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
      }
    ])

    // Primera cuenta hereda los datos previos
    const scopeA = await store.setStoreScope('user-a')
    expect(scopeA.notes).toHaveLength(1)
    expect(scopeA.notes[0].id).toBe('legacy-1')

    // Segunda cuenta empieza completamente aislada
    const scopeB = await store.setStoreScope('user-b')
    expect(scopeB.notes).toEqual([])

    await store.writeStore('notes', [
      {
        id: 'b-1',
        subjectId: null,
        title: 'Solo B',
        content: 'Privado',
        createdAt: '2026-01-02T00:00:00Z',
        updatedAt: '2026-01-02T00:00:00Z'
      }
    ])

    const backA = await store.setStoreScope('user-a')
    expect(backA.notes.map((n) => n.id)).toEqual(['legacy-1'])
  })
})
