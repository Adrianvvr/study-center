/** Tipos compartidos entre main, preload y renderer. */

export type StoreKey = 'settings' | 'notes' | 'subjects' | 'reminders' | 'sessions'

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

/** Estado de un tema del temario. */
export type TopicStatus = 'todo' | 'doing' | 'done'

export interface Topic {
  id: string
  title: string
  status: TopicStatus
  /** Vueltas de repaso completadas */
  reviews: number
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
}

export interface Note {
  id: string
  subjectId: string | null
  title: string
  /** Contenido Markdown */
  content: string
  createdAt: string
  updatedAt: string
}

export interface Reminder {
  id: string
  title: string
  /** ISO date; si isExam es true, fecha del examen */
  date: string | null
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
  sessions: []
}

export const IPC = {
  storeRead: 'store:read',
  storeWrite: 'store:write',
  storePath: 'store:path',
  audioList: 'audio:list'
} as const
