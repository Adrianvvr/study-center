/** Tipos compartidos entre main, preload y renderer. */

/**
 * Metadatos de un PDF de una asignatura. El archivo permanece en su ubicación original
 * (`path`); los documentos antiguos sin `path` siguen leyéndose desde IndexedDB.
 */
export interface PdfDocMeta {
  id: string
  subjectId: string
  name: string
  /** Ruta absoluta del archivo en el equipo */
  path?: string
  size: number
  /** Número de páginas (se calcula al subir; los documentos antiguos lo completan al abrirse) */
  pages?: number
  addedAt: string
}

/** Trazo libre. Coordenadas normalizadas 0-1 respecto al tamaño de la página. */
export interface PdfStroke {
  id: string
  kind: 'stroke'
  tool: 'pen' | 'highlighter'
  color: string
  /** Grosor relativo al ancho de la página */
  width: number
  points: [number, number][]
}

/** Nota de texto. Posición (esquina superior izquierda) normalizada 0-1. */
export interface PdfText {
  id: string
  kind: 'text'
  x: number
  y: number
  text: string
  color: string
  /** Tamaño de fuente relativo al ancho de la página */
  size: number
  /** Tamaño de la celda (relativo a la página). Sin definir = se ajusta al texto */
  w?: number
  h?: number
  bold?: boolean
  italic?: boolean
  underline?: boolean
}

/** Foto pegada. Posición y ancho normalizados; `ratio` = alto / ancho en píxeles. */
export interface PdfImage {
  id: string
  kind: 'image'
  x: number
  y: number
  /** Ancho relativo al ancho de la página */
  w: number
  ratio: number
  /** Data URL de la imagen */
  src: string
}

export type PdfAnnotation = PdfStroke | PdfText | PdfImage | PdfHighlight

/**
 * Subrayado de texto real: rectángulos normalizados 0-1 [x, y, ancho, alto]
 * alineados con cada línea del texto seleccionado.
 */
export interface PdfHighlight {
  id: string
  kind: 'highlight'
  color: string
  rects: [number, number, number, number][]
  /** Texto subrayado (referencia) */
  text?: string
}

/** Anotaciones de un documento, indexadas por número de página (1-based). */
export type PdfAnnotations = Record<number, PdfAnnotation[]>

export type StoreKey = 'settings' | 'notes' | 'subjects' | 'reminders' | 'sessions' | 'agenda'

export interface AgendaTask {
  id: string
  text: string
  done: boolean
}

export interface AgendaDay {
  /** Texto libre planificado para este día */
  text: string
  /** Objetivos o tareas rápidas del día */
  tasks?: AgendaTask[]
  updatedAt?: string
}

/** Entradas de la agenda indexadas por fecha local 'YYYY-MM-DD'. */
export type AgendaData = Record<string, AgendaDay>

export interface Settings {
  /** Nombre del usuario (login sin contraseña). Vacío/undefined = aún sin entrar */
  userName?: string
  theme: 'light' | 'dark'
  palette: string
  /** Tema temático (colores + fondo propio). null = solo paleta */
  themeId?: string | null
  wallpaper: string | null
  /** Fondo de la galería (id de tema) independiente del tema activo. null = el del tema */
  wallpaperId?: string | null
  layout: 'default' | 'compact' | 'focus'
  /** Intensidad del velo sobre el fondo: nítido, equilibrado (por defecto) o lectura intensa */
  wallpaperVeil?: 'clear' | 'balanced' | 'strong'
  pomodoro: {
    studyMinutes: number
    shortBreakMinutes: number
    longBreakMinutes: number
    sessionsBeforeLongBreak: number
  }
  audio: { volume: number; lastTrack: string | null }
  /** Notificaciones del sistema para exámenes próximos */
  examAlerts: { enabled: boolean; days: number }
  /** Notificación del sistema el día de cada recordatorio */
  reminderAlerts?: boolean
}

/** Fases de estudio de un tema */
export interface TopicPhases {
  read: boolean // Leído
  summary: boolean // Resumen
  reviewed: boolean // Repasado
}

/** Estado de un tema del temario. */
export type TopicStatus = 'todo' | 'doing' | 'done'

export interface Topic {
  id: string
  title: string
  status?: TopicStatus
  /** Vueltas de repaso completadas */
  reviews?: number
  phases?: TopicPhases
  /** Marcado manualmente como tema flojo o que requiere refuerzo prioritario */
  weak?: boolean
}

export type StageKind = 'study' | 'review' | 'exams'

/** Etapa del plan de una asignatura (estudio, repaso, exámenes…). */
export interface Stage {
  id: string
  name: string
  kind: StageKind
  /** Fechas locales YYYY-MM-DD opcionales */
  start: string | null
  end: string | null
  done: boolean
}

/** Examen de práctica / simulacro realizado. */
export interface PracticeAttempt {
  id: string
  /** Examen (recordatorio isExam) al que prepara; null = práctica general */
  examId: string | null
  /** Fecha local YYYY-MM-DD */
  date: string
  /** Nota obtenida (null = solo contar) */
  score: number | null
  /** Nota máxima posible */
  max: number
}

/** Nota rápida o recordatorio en texto plano vinculado a una asignatura */
export interface QuickNote {
  id: string
  text: string
  createdAt: string
  done?: boolean
}

export interface Subject {
  id: string
  name: string
  color: string
  /** Progreso manual 0-100 (solo se usa si no hay temario) */
  progress: number
  createdAt: string
  topics?: Topic[]
  stages?: Stage[]
  practice?: PracticeAttempt[]
  quickNotes?: QuickNote[]
  /** Objetivo de vueltas al temario para calcular progreso (por defecto 1) */
  targetVueltas?: number
}

export interface Note {
  id: string
  subjectId: string | null
  title: string
  /** Contenido en texto plano (usado para búsquedas, vistas previas y respaldo) */
  content: string
  /** Formato enriquecido visual ligero (negrita, cursiva, subrayado, subtítulos, listas) */
  contentHtml?: string
  /** Si está fijada en la parte superior del listado */
  pinned?: boolean
  createdAt: string
  updatedAt: string
}

export interface Reminder {
  id: string
  title: string
  /** ISO date; si isExam es true, fecha del examen */
  date: string | null
  /** Hora opcional HH:MM (p. ej. '09:30') */
  time?: string | null
  isExam: boolean
  done: boolean
  /** Asignatura vinculada (opcional) */
  subjectId?: string | null
  /** Nota real obtenida en el examen */
  grade?: number | null
}

/** Sesión de estudio completada (Pomodoro). */
export interface StudySession {
  id: string
  subjectId: string | null
  /** Fecha local YYYY-MM-DD */
  date: string
  minutes: number
  endedAt: string
}

/** ── Asistente de Estudio con IA ─────────────────────────────────────────── */

export type AiProvider = 'gemini' | 'groq'

export type AiQuickAction = 'explain' | 'keypoints' | 'challenge' | 'gaps'

export type AiErrorCode =
  | 'MISSING_API_KEY'
  | 'RATE_LIMIT'
  | 'AUTH_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'INVALID_JSON'
  | 'EMPTY_CONTENT'
  | 'PDF_EXTRACTION_ERROR'
  | 'UNKNOWN_ERROR'

export interface AiError {
  code: AiErrorCode
  message: string
  retryAfterSeconds?: number
  provider?: AiProvider
}

export type AiResult<T> =
  | {
      ok: true
      data: T
      provider: AiProvider
      model: string
      truncated?: boolean
      extractedPages?: number
    }
  | {
      ok: false
      error: AiError
    }

export interface AiStatus {
  configured: boolean
  provider: AiProvider
  model: string
  hasGeminiKey: boolean
  hasGroqKey: boolean
}

export interface AiChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AiAskRequest {
  sourceType: 'note' | 'pdf' | 'subject'
  sourceTitle: string
  subjectName?: string
  /** Texto plano de los apuntes (notas) */
  text?: string
  /** Ruta local del PDF (se extrae y cachea en el Main Process) */
  pdfPath?: string
  /** Bytes de respaldo para PDFs antiguos de IndexedDB sin ruta local */
  pdfBytes?: Uint8Array
  /** Fragmento seleccionado por el usuario para enfocar la consulta */
  selectedExcerpt?: string
  /** Acción rápida de 1 clic opcional */
  action?: AiQuickAction
  /** Historial reciente de la conversación */
  messages: AiChatMessage[]
}

export interface AiAskResponse {
  answer: string
}

export interface ExtractSyllabusRequest {
  subjectName?: string
  pdfPath?: string
  pdfBytes?: Uint8Array
  text?: string
}

export interface ExtractSyllabusResponse {
  topics: string[]
}

export interface ScheduleTopicInput {
  id: string
  title: string
  weak: boolean
  reviews: number
  targetVueltas: number
  phases: TopicPhases
  progressPct: number
}

export interface ScheduleExamInput {
  id: string
  title: string
  date: string
  daysLeft: number
}

export interface PrioritizeScheduleRequest {
  subjectName: string
  todayIso: string
  targetVueltas: number
  topics: ScheduleTopicInput[]
  exams: ScheduleExamInput[]
}

export interface PrioritizedTopic {
  topicTitle: string
  priority: 'alta' | 'media' | 'baja'
  reason: string
  recommendedAction: string
}

export interface SpacedReviewSession {
  /** Fecha local YYYY-MM-DD */
  date: string
  dayLabel: string
  topics: string[]
  focus: string
  estimatedMinutes: number
  intervalLabel: string
}

export interface SpacedRepetitionPlan {
  summary: string
  examFocus: string
  priorities: PrioritizedTopic[]
  schedule: SpacedReviewSession[]
  tips: string[]
}

export interface StoreSchema {
  settings: Settings
  notes: Note[]
  subjects: Subject[]
  reminders: Reminder[]
  sessions: StudySession[]
  agenda: AgendaData
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  palette: 'lavender',
  themeId: null,
  wallpaper: null,
  layout: 'default',
  pomodoro: {
    studyMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    sessionsBeforeLongBreak: 4
  },
  audio: { volume: 0.5, lastTrack: null },
  examAlerts: { enabled: true, days: 3 },
  reminderAlerts: true
}

export const DEFAULTS: StoreSchema = {
  settings: DEFAULT_SETTINGS,
  notes: [],
  subjects: [],
  reminders: [],
  sessions: [],
  agenda: {}
}

export const IPC = {
  storeRead: 'store:read',
  storeWrite: 'store:write',
  storeWriteSync: 'store:write-sync',
  storePath: 'store:path',
  storeOpenFolder: 'store:open-folder',
  winProgress: 'win:progress',
  audioList: 'audio:list',
  pdfPick: 'pdf:pick',
  pdfRead: 'pdf:read',
  pdfStat: 'pdf:stat',
  pdfRelinkFolder: 'pdf:relink-folder',
  annLoad: 'pdf:ann-load',
  annSave: 'pdf:ann-save',
  annSaveSync: 'pdf:ann-save-sync',
  annDelete: 'pdf:ann-delete',
  aiStatus: 'ai:status',
  aiAsk: 'ai:ask',
  aiExtractSyllabus: 'ai:extract-syllabus',
  aiPrioritizeSchedule: 'ai:prioritize-schedule'
} as const
