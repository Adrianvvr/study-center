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
  /** Ruta del PDF en Supabase Storage (<userId>/<docId>.pdf) para acceso multi-dispositivo */
  storagePath?: string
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
  /** Escala de tamaño de texto para confort de lectura */
  fontScale?: 'normal' | 'large'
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

export interface AuthUser {
  id: string
  email: string
  displayName: string
  mode: 'cloud' | 'local-preview'
}

export type SyncStatus = 'local-preview' | 'synced' | 'syncing' | 'offline' | 'error'

export const IPC = {
  storeRead: 'store:read',
  storeReadAll: 'store:read-all',
  storeSetScope: 'store:set-scope',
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
  annDelete: 'pdf:ann-delete'
} as const
