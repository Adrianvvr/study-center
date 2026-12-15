import type {
  AgendaData,
  AgendaDay,
  Note,
  PdfAnnotations,
  PdfDocMeta,
  Reminder,
  Settings,
  StudySession,
  Subject
} from '../shared/types'
import { DEFAULT_SETTINGS } from '../shared/types'
import { isSupabaseConfigured, supabase } from './supabase'

export interface CloudSnapshot {
  settings: Settings
  subjects: Subject[]
  notes: Note[]
  reminders: Reminder[]
  sessions: StudySession[]
  agenda: AgendaData
  pdfDocs: PdfDocMeta[]
  pdfAnnotations: Record<string, PdfAnnotations>
}

export interface CollectionDiff<T> {
  upserts: T[]
  deletes: string[]
}

export type OutboxOp =
  | { kind: 'upsert'; table: string; rows: Record<string, unknown>[]; onConflict: string }
  | { kind: 'delete'; table: string; keyCol: string; keys: string[] }

const OUTBOX_PREFIX = 'study-center:sync-outbox:'
const MAX_CUSTOM_WALLPAPER_CHARS = 250_000
export const PDF_STORAGE_BUCKET = 'study-pdfs'
export const MAX_CLOUD_PDF_BYTES = 45 * 1024 * 1024

export function buildPdfStoragePath(userId: string, docId: string): string {
  return `${userId}/${docId}.pdf`
}

export async function uploadPdfBinary(
  userId: string,
  docId: string,
  bytes: Uint8Array | Blob
): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null
  const size = bytes instanceof Blob ? bytes.size : bytes.byteLength
  if (size <= 0 || size > MAX_CLOUD_PDF_BYTES) return null

  const storagePath = buildPdfStoragePath(userId, docId)
  const blob =
    bytes instanceof Blob ? bytes : new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })
  const { error } = await supabase.storage.from(PDF_STORAGE_BUCKET).upload(storagePath, blob, {
    contentType: 'application/pdf',
    upsert: true
  })
  if (error) throw new Error(error.message)
  return storagePath
}

export async function downloadPdfBinary(storagePath: string): Promise<Uint8Array | null> {
  if (!isSupabaseConfigured || !supabase || !storagePath) return null
  const { data, error } = await supabase.storage.from(PDF_STORAGE_BUCKET).download(storagePath)
  if (error || !data) return null
  return new Uint8Array(await data.arrayBuffer())
}

export async function deletePdfBinary(storagePath: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !storagePath) return
  await supabase.storage.from(PDF_STORAGE_BUCKET).remove([storagePath]).catch(() => {})
}

export function computeCollectionDiff<T>(
  prevList: readonly T[],
  nextList: readonly T[],
  getKey: (item: T) => string,
  fingerprint: (item: T) => string = (x) => JSON.stringify(x)
): CollectionDiff<T> {
  const prevMap = new Map<string, string>()
  for (const item of prevList) {
    prevMap.set(getKey(item), fingerprint(item))
  }

  const nextKeys = new Set<string>()
  const upserts: T[] = []
  for (const item of nextList) {
    const k = getKey(item)
    nextKeys.add(k)
    const fp = fingerprint(item)
    if (prevMap.get(k) !== fp) {
      upserts.push(item)
    }
  }

  const deletes: string[] = []
  for (const k of prevMap.keys()) {
    if (!nextKeys.has(k)) deletes.push(k)
  }

  return { upserts, deletes }
}

/** Limpia fondos base64 enormes antes de subir ajustes a la nube. */
export function sanitizeSettingsForCloud(settings: Settings): Settings {
  if (settings.wallpaper && settings.wallpaper.length > MAX_CUSTOM_WALLPAPER_CHARS) {
    return { ...settings, wallpaper: null }
  }
  return settings
}

// ── Mapeadores App <-> Supabase Postgres ─────────────────────────────────────

export function mapSubjectToRow(userId: string, s: Subject): Record<string, unknown> {
  return {
    user_id: userId,
    id: s.id,
    name: s.name,
    color: s.color,
    progress: s.progress ?? 0,
    target_vueltas: Math.max(1, s.targetVueltas ?? 1),
    topics: s.topics ?? [],
    stages: s.stages ?? [],
    practice: s.practice ?? [],
    created_at: s.createdAt,
    updated_at: new Date().toISOString()
  }
}

export function mapRowToSubject(row: Record<string, unknown>): Subject {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    color: String(row.color ?? '#b8a4f0'),
    progress: Number(row.progress ?? 0),
    targetVueltas: Number(row.target_vueltas ?? 1),
    topics: Array.isArray(row.topics) ? (row.topics as Subject['topics']) : [],
    stages: Array.isArray(row.stages) ? (row.stages as Subject['stages']) : [],
    practice: Array.isArray(row.practice) ? (row.practice as Subject['practice']) : [],
    quickNotes: [],
    createdAt: String(row.created_at ?? new Date().toISOString())
  }
}

export function mapNoteToRow(userId: string, n: Note): Record<string, unknown> {
  return {
    user_id: userId,
    id: n.id,
    subject_id: n.subjectId,
    title: n.title,
    content: n.content,
    content_html: n.contentHtml ?? null,
    pinned: Boolean(n.pinned),
    created_at: n.createdAt,
    updated_at: n.updatedAt
  }
}

export function mapRowToNote(row: Record<string, unknown>): Note {
  return {
    id: String(row.id),
    subjectId: typeof row.subject_id === 'string' ? row.subject_id : null,
    title: String(row.title ?? ''),
    content: String(row.content ?? ''),
    contentHtml: typeof row.content_html === 'string' ? row.content_html : undefined,
    pinned: Boolean(row.pinned),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString())
  }
}

export function mapReminderToRow(userId: string, r: Reminder): Record<string, unknown> {
  return {
    user_id: userId,
    id: r.id,
    subject_id: r.subjectId ?? null,
    title: r.title,
    date: r.date,
    time: r.time ?? null,
    is_exam: Boolean(r.isExam),
    done: Boolean(r.done),
    grade: r.grade ?? null,
    updated_at: new Date().toISOString()
  }
}

export function mapRowToReminder(row: Record<string, unknown>): Reminder {
  return {
    id: String(row.id),
    subjectId: typeof row.subject_id === 'string' ? row.subject_id : null,
    title: String(row.title ?? ''),
    date: typeof row.date === 'string' ? row.date : null,
    time: typeof row.time === 'string' ? row.time : null,
    isExam: Boolean(row.is_exam),
    done: Boolean(row.done),
    grade: typeof row.grade === 'number' ? row.grade : null
  }
}

export function mapSessionToRow(userId: string, s: StudySession): Record<string, unknown> {
  return {
    user_id: userId,
    id: s.id,
    subject_id: s.subjectId,
    date: s.date,
    minutes: s.minutes,
    ended_at: s.endedAt
  }
}

export function mapRowToSession(row: Record<string, unknown>): StudySession {
  return {
    id: String(row.id),
    subjectId: typeof row.subject_id === 'string' ? row.subject_id : null,
    date: String(row.date),
    minutes: Number(row.minutes ?? 0),
    endedAt: String(row.ended_at ?? new Date().toISOString())
  }
}

export function mapAgendaToRow(
  userId: string,
  date: string,
  day: AgendaDay
): Record<string, unknown> {
  return {
    user_id: userId,
    date,
    text_content: day.text ?? '',
    tasks: day.tasks ?? [],
    updated_at: day.updatedAt ?? new Date().toISOString()
  }
}

export function mapRowToAgendaEntry(row: Record<string, unknown>): [string, AgendaDay] {
  return [
    String(row.date),
    {
      text: String(row.text_content ?? ''),
      tasks: Array.isArray(row.tasks) ? (row.tasks as AgendaDay['tasks']) : [],
      updatedAt: typeof row.updated_at === 'string' ? row.updated_at : undefined
    }
  ]
}

export function mapPdfDocToRow(userId: string, d: PdfDocMeta): Record<string, unknown> {
  return {
    user_id: userId,
    id: d.id,
    subject_id: d.subjectId,
    name: d.name,
    local_path: d.path ?? null,
    storage_path: d.storagePath ?? null,
    size: d.size,
    pages: d.pages ?? null,
    added_at: d.addedAt,
    updated_at: new Date().toISOString()
  }
}

export function mapRowToPdfDoc(row: Record<string, unknown>): PdfDocMeta {
  return {
    id: String(row.id),
    subjectId: String(row.subject_id),
    name: String(row.name ?? ''),
    path: typeof row.local_path === 'string' ? row.local_path : undefined,
    storagePath: typeof row.storage_path === 'string' ? row.storage_path : undefined,
    size: Number(row.size ?? 0),
    pages: typeof row.pages === 'number' ? row.pages : undefined,
    addedAt: String(row.added_at ?? new Date().toISOString())
  }
}

// ── Cola Offline (Outbox) ────────────────────────────────────────────────────

export function loadOutbox(userId: string): OutboxOp[] {
  try {
    const raw = localStorage.getItem(`${OUTBOX_PREFIX}${userId}`)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as OutboxOp[]) : []
  } catch {
    return []
  }
}

export function saveOutbox(userId: string, ops: OutboxOp[]): void {
  try {
    if (ops.length === 0) localStorage.removeItem(`${OUTBOX_PREFIX}${userId}`)
    else localStorage.setItem(`${OUTBOX_PREFIX}${userId}`, JSON.stringify(ops))
  } catch {
    /* ignore quota errors */
  }
}

export async function executeOutboxOp(userId: string, op: OutboxOp): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return
  if (op.kind === 'upsert') {
    if (op.rows.length === 0) return
    const { error } = await supabase
      .from(op.table)
      .upsert(op.rows, { onConflict: op.onConflict })
    if (error) throw new Error(error.message)
  } else {
    if (op.keys.length === 0) return
    const { error } = await supabase
      .from(op.table)
      .delete()
      .eq('user_id', userId)
      .in(op.keyCol, op.keys)
    if (error) throw new Error(error.message)
  }
}

export async function flushOutbox(userId: string): Promise<OutboxOp[]> {
  const queue = loadOutbox(userId)
  if (!queue.length || !isSupabaseConfigured || !supabase) return queue
  const remaining: OutboxOp[] = []
  for (let i = 0; i < queue.length; i++) {
    try {
      await executeOutboxOp(userId, queue[i])
    } catch {
      remaining.push(...queue.slice(i))
      break
    }
  }
  saveOutbox(userId, remaining)
  return remaining
}

// ── Pull / Push completo inicial ─────────────────────────────────────────────

export async function pullCloudSnapshot(userId: string): Promise<{
  snapshot: CloudSnapshot
  hasRemoteData: boolean
}> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase no configurado')
  }

  const [
    settingsRes,
    subjectsRes,
    notesRes,
    remindersRes,
    sessionsRes,
    agendaRes,
    pdfDocsRes,
    pdfAnnRes
  ] = await Promise.all([
    supabase.from('user_settings').select('settings').eq('user_id', userId).maybeSingle(),
    supabase.from('subjects').select('*').eq('user_id', userId),
    supabase.from('notes').select('*').eq('user_id', userId),
    supabase.from('reminders').select('*').eq('user_id', userId),
    supabase.from('study_sessions').select('*').eq('user_id', userId),
    supabase.from('agenda_days').select('*').eq('user_id', userId),
    supabase.from('pdf_documents').select('*').eq('user_id', userId),
    supabase.from('pdf_annotations').select('*').eq('user_id', userId)
  ])

  const firstErr =
    settingsRes.error ||
    subjectsRes.error ||
    notesRes.error ||
    remindersRes.error ||
    sessionsRes.error ||
    agendaRes.error ||
    pdfDocsRes.error ||
    pdfAnnRes.error
  if (firstErr) throw new Error(firstErr.message)

  const remoteSettings = settingsRes.data?.settings as Partial<Settings> | undefined
  const subjects = (subjectsRes.data ?? []).map((r) => mapRowToSubject(r as Record<string, unknown>))
  const notes = (notesRes.data ?? []).map((r) => mapRowToNote(r as Record<string, unknown>))
  const reminders = (remindersRes.data ?? []).map((r) =>
    mapRowToReminder(r as Record<string, unknown>)
  )
  const sessions = (sessionsRes.data ?? []).map((r) => mapRowToSession(r as Record<string, unknown>))
  const agenda: AgendaData = {}
  for (const row of agendaRes.data ?? []) {
    const [date, day] = mapRowToAgendaEntry(row as Record<string, unknown>)
    agenda[date] = day
  }
  const pdfDocs = (pdfDocsRes.data ?? []).map((r) => mapRowToPdfDoc(r as Record<string, unknown>))
  const pdfAnnotations: Record<string, PdfAnnotations> = {}
  for (const row of pdfAnnRes.data ?? []) {
    const r = row as Record<string, unknown>
    if (typeof r.doc_id === 'string' && r.annotations && typeof r.annotations === 'object') {
      pdfAnnotations[r.doc_id] = r.annotations as PdfAnnotations
    }
  }

  const hasRemoteData =
    Boolean(remoteSettings) ||
    subjects.length > 0 ||
    notes.length > 0 ||
    reminders.length > 0 ||
    sessions.length > 0 ||
    Object.keys(agenda).length > 0 ||
    pdfDocs.length > 0

  return {
    snapshot: {
      settings: { ...DEFAULT_SETTINGS, ...(remoteSettings ?? {}) },
      subjects,
      notes,
      reminders,
      sessions,
      agenda,
      pdfDocs,
      pdfAnnotations
    },
    hasRemoteData
  }
}

export async function pushFullSnapshot(userId: string, snap: CloudSnapshot): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return
  const ops: OutboxOp[] = [
    {
      kind: 'upsert',
      table: 'user_settings',
      onConflict: 'user_id',
      rows: [
        {
          user_id: userId,
          settings: sanitizeSettingsForCloud(snap.settings),
          updated_at: new Date().toISOString()
        }
      ]
    }
  ]

  if (snap.subjects.length > 0) {
    ops.push({
      kind: 'upsert',
      table: 'subjects',
      onConflict: 'user_id,id',
      rows: snap.subjects.map((s) => mapSubjectToRow(userId, s))
    })
  }
  if (snap.notes.length > 0) {
    ops.push({
      kind: 'upsert',
      table: 'notes',
      onConflict: 'user_id,id',
      rows: snap.notes.map((n) => mapNoteToRow(userId, n))
    })
  }
  if (snap.reminders.length > 0) {
    ops.push({
      kind: 'upsert',
      table: 'reminders',
      onConflict: 'user_id,id',
      rows: snap.reminders.map((r) => mapReminderToRow(userId, r))
    })
  }
  if (snap.sessions.length > 0) {
    ops.push({
      kind: 'upsert',
      table: 'study_sessions',
      onConflict: 'user_id,id',
      rows: snap.sessions.map((s) => mapSessionToRow(userId, s))
    })
  }
  const agendaEntries = Object.entries(snap.agenda)
  if (agendaEntries.length > 0) {
    ops.push({
      kind: 'upsert',
      table: 'agenda_days',
      onConflict: 'user_id,date',
      rows: agendaEntries.map(([d, day]) => mapAgendaToRow(userId, d, day))
    })
  }
  if (snap.pdfDocs.length > 0) {
    ops.push({
      kind: 'upsert',
      table: 'pdf_documents',
      onConflict: 'user_id,id',
      rows: snap.pdfDocs.map((d) => mapPdfDocToRow(userId, d))
    })
  }
  const annEntries = Object.entries(snap.pdfAnnotations)
  if (annEntries.length > 0) {
    ops.push({
      kind: 'upsert',
      table: 'pdf_annotations',
      onConflict: 'user_id,doc_id',
      rows: annEntries.map(([docId, ann]) => ({
        user_id: userId,
        doc_id: docId,
        annotations: ann,
        updated_at: new Date().toISOString()
      }))
    })
  }

  for (const op of ops) {
    await executeOutboxOp(userId, op)
  }
}
