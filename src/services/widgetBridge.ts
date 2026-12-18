import { Capacitor, registerPlugin } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import type { AgendaData, Reminder, StudySession, Subject } from '../shared/types'
import { daysLeft } from '../lib/dates'
import { isExamReminder } from '../lib/exams'
import type { Phase } from '../context/PomodoroContext'

export const WIDGET_DATA_KEY = 'study_center_widget_data'

export interface WidgetBridgeNativePlugin {
  refreshWidgets(): Promise<void>
}

const WidgetBridgeNative = registerPlugin<WidgetBridgeNativePlugin>('WidgetBridge')

export interface WidgetListItem {
  title: string
  meta: string
  kind: 'exam' | 'reminder' | 'agenda'
}

export interface WidgetStudyData {
  updatedAt: string
  nextTaskTitle: string
  nextTaskSubtitle: string
  nextTaskKind: 'exam' | 'reminder' | 'agenda' | 'none'
  pendingTasksCount: number
  upcomingExamsCount: number
  subjectsCount: number
  avgProgress: number
  todaySessions: number
  todayMinutes: number
  pomodoroState: 'running' | 'paused' | 'idle'
  pomodoroPhase: Phase
  pomodoroRemainingSec: number
  pomodoroDisplay: string
  streakDays: number
  todayDoneCount: number
  todayTotalCount: number
  nextExamTitle: string | null
  nextExamBadge: string | null
  agendaItems: WidgetListItem[]
  moreItemsCount: number
}

export interface WidgetBridgeInput {
  subjects: Subject[]
  reminders: Reminder[]
  sessions: StudySession[]
  agenda: AgendaData
  today: string
  pomodoro: {
    phase: Phase
    running: boolean
    remainingSec: number
    totalSec: number
  }
}

function formatDayBadge(days: number | null): string {
  if (days === null) return ''
  if (days < 0) return 'Vencido'
  if (days === 0) return 'Hoy'
  if (days === 1) return 'Mañana'
  return `En ${days} días`
}

function formatCompactBadge(days: number | null, time?: string | null): string {
  const safeTime = time || ''
  if (days === null) return safeTime || 'Pend.'
  if (days < 0) return 'Vencido'
  if (days === 0) return safeTime || 'Hoy'
  if (days === 1) return safeTime ? `Mañ. ${safeTime}` : 'Mañana'
  return `En ${days}d`
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  const dt = new Date(y, m - 1, d + deltaDays)
  const yy = dt.getFullYear()
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const dd = String(dt.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

function computeStreakDays(sessions: StudySession[], today: string): number {
  const dates = new Set<string>()
  for (const s of sessions) {
    if (s.date && (s.minutes ?? 0) > 0) dates.add(s.date)
  }
  if (dates.size === 0) return 0

  let cursor = dates.has(today) ? today : shiftIsoDate(today, -1)
  if (!dates.has(cursor)) return 0

  let streak = 0
  while (dates.has(cursor) && streak < 3650) {
    streak += 1
    cursor = shiftIsoDate(cursor, -1)
  }
  return streak
}

function compareRemindersByDate(a: Reminder, b: Reminder): number {
  const da = daysLeft(a.date)
  const db = daysLeft(b.date)
  if (da === null && db === null) return a.title.localeCompare(b.title)
  if (da === null) return 1
  if (db === null) return -1
  if (da !== db) return da - db
  return (a.time ?? '99:99').localeCompare(b.time ?? '99:99')
}

function formatPomodoroClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function buildWidgetStudyData(input: WidgetBridgeInput): WidgetStudyData {
  const { subjects, reminders, sessions, agenda, today, pomodoro } = input

  const pendingReminders = reminders.filter((r) => !r.done)
  const pendingExams = pendingReminders
    .filter((r) => {
      if (!isExamReminder(r)) return false
      const d = daysLeft(r.date)
      return d !== null && d >= 0
    })
    .sort(compareRemindersByDate)

  const pendingNonExams = pendingReminders
    .filter((r) => !isExamReminder(r))
    .sort(compareRemindersByDate)

  const pendingTodayAgendaTasks = (agenda[today]?.tasks ?? []).filter((t) => !t.done)

  let nextTaskTitle = 'Sin tareas pendientes'
  let nextTaskSubtitle = '¡Todo al día!'
  let nextTaskKind: WidgetStudyData['nextTaskKind'] = 'none'

  if (pendingExams.length > 0) {
    const exam = pendingExams[0]
    const dayStr = formatDayBadge(daysLeft(exam.date))
    const timePart = exam.time ? ` ${exam.time}` : ''
    nextTaskTitle = exam.title
    nextTaskSubtitle = `Examen · ${dayStr}${timePart}`
    nextTaskKind = 'exam'
  } else if (pendingNonExams.length > 0) {
    const rem = pendingNonExams[0]
    const dayStr = formatDayBadge(daysLeft(rem.date))
    const timePart = rem.time ? ` ${rem.time}` : ''
    nextTaskTitle = rem.title
    nextTaskSubtitle = dayStr ? `Recordatorio · ${dayStr}${timePart}` : 'Recordatorio pendiente'
    nextTaskKind = 'reminder'
  } else if (pendingTodayAgendaTasks.length > 0) {
    nextTaskTitle = pendingTodayAgendaTasks[0].text
    nextTaskSubtitle = 'Agenda de hoy'
    nextTaskKind = 'agenda'
  }

  const pendingTasksCount = pendingReminders.length + pendingTodayAgendaTasks.length
  const upcomingExamsCount = pendingExams.filter((e) => (daysLeft(e.date) ?? 999) <= 14).length

  const subjectsCount = subjects.length
  const avgProgress =
    subjectsCount > 0
      ? Math.round(
          subjects.reduce((acc, s) => acc + Math.min(100, Math.max(0, s.progress || 0)), 0) /
            subjectsCount
        )
      : 0

  let todaySessions = 0
  let todayMinutes = 0
  for (const s of sessions) {
    if (s.date === today) {
      todaySessions += 1
      todayMinutes += s.minutes || 0
    }
  }

  const pomodoroRemainingSec = Math.max(0, Math.floor(pomodoro.remainingSec))
  const pomodoroTotalSec = Math.max(0, Math.floor(pomodoro.totalSec))
  const pomodoroState: WidgetStudyData['pomodoroState'] = pomodoro.running
    ? 'running'
    : pomodoroRemainingSec < pomodoroTotalSec
      ? 'paused'
      : 'idle'

  const phaseLabel = pomodoro.phase === 'study' ? 'Estudio' : 'Descanso'
  const clock = formatPomodoroClock(pomodoroRemainingSec)
  const pomodoroDisplay =
    pomodoroState === 'running'
      ? `▶ ${phaseLabel} · ${clock}`
      : pomodoroState === 'paused'
        ? `⏸ ${phaseLabel} · ${clock}`
        : `Pomodoro · ${Math.max(1, Math.round(pomodoroTotalSec / 60))} min`

  const streakDays = computeStreakDays(sessions, today)

  const todayAgendaAll = agenda[today]?.tasks ?? []
  const todayRemindersAll = reminders.filter((r) => r.date === today)
  const todayTotalCount = todayAgendaAll.length + todayRemindersAll.length
  const todayDoneCount =
    todayAgendaAll.filter((t) => t.done).length + todayRemindersAll.filter((r) => r.done).length

  const nextExam = pendingExams[0] ?? null
  const nextExamTitle = nextExam ? nextExam.title : null
  const nextExamBadge = nextExam ? formatCompactBadge(daysLeft(nextExam.date), nextExam.time) : null

  const dueTodayOrOverdueReminders = pendingReminders
    .filter((r) => {
      const d = daysLeft(r.date)
      return d !== null && d <= 0
    })
    .sort(compareRemindersByDate)

  const futureReminders = pendingReminders
    .filter((r) => {
      const d = daysLeft(r.date)
      return d === null || d > 0
    })
    .sort(compareRemindersByDate)

  const combinedItems: WidgetListItem[] = [
    ...dueTodayOrOverdueReminders.map((r): WidgetListItem => ({
      title: r.title,
      meta: formatCompactBadge(daysLeft(r.date), r.time),
      kind: isExamReminder(r) ? 'exam' : 'reminder'
    })),
    ...pendingTodayAgendaTasks.map((t): WidgetListItem => ({
      title: t.text,
      meta: 'Hoy',
      kind: 'agenda'
    })),
    ...futureReminders.map((r): WidgetListItem => ({
      title: r.title,
      meta: formatCompactBadge(daysLeft(r.date), r.time),
      kind: isExamReminder(r) ? 'exam' : 'reminder'
    }))
  ]

  const agendaItems = combinedItems.slice(0, 3)
  const moreItemsCount = Math.max(0, combinedItems.length - agendaItems.length)

  return {
    updatedAt: new Date().toISOString(),
    nextTaskTitle,
    nextTaskSubtitle,
    nextTaskKind,
    pendingTasksCount,
    upcomingExamsCount,
    subjectsCount,
    avgProgress,
    todaySessions,
    todayMinutes,
    pomodoroState,
    pomodoroPhase: pomodoro.phase,
    pomodoroRemainingSec,
    pomodoroDisplay,
    streakDays,
    todayDoneCount,
    todayTotalCount,
    nextExamTitle,
    nextExamBadge,
    agendaItems,
    moreItemsCount
  }
}

let lastSyncedDigest: string | null = null

export function resetWidgetBridgeCache(): void {
  lastSyncedDigest = null
}

export async function syncWidgetData(data: WidgetStudyData): Promise<void> {
  const digestPayload = {
    nextTaskTitle: data.nextTaskTitle,
    nextTaskSubtitle: data.nextTaskSubtitle,
    nextTaskKind: data.nextTaskKind,
    pendingTasksCount: data.pendingTasksCount,
    upcomingExamsCount: data.upcomingExamsCount,
    subjectsCount: data.subjectsCount,
    avgProgress: data.avgProgress,
    todaySessions: data.todaySessions,
    todayMinutes: data.todayMinutes,
    pomodoroState: data.pomodoroState,
    pomodoroPhase: data.pomodoroPhase,
    pomodoroRemainingSec: data.pomodoroRemainingSec,
    pomodoroDisplay: data.pomodoroDisplay,
    streakDays: data.streakDays,
    todayDoneCount: data.todayDoneCount,
    todayTotalCount: data.todayTotalCount,
    nextExamTitle: data.nextExamTitle,
    nextExamBadge: data.nextExamBadge,
    agendaItems: data.agendaItems,
    moreItemsCount: data.moreItemsCount
  }
  const digest = JSON.stringify(digestPayload)
  if (digest === lastSyncedDigest) return
  lastSyncedDigest = digest

  try {
    await Preferences.set({
      key: WIDGET_DATA_KEY,
      value: JSON.stringify(data)
    })
  } catch {
    /* ignore storage write error outside browser/native */
  }

  if (Capacitor.isNativePlatform()) {
    try {
      await WidgetBridgeNative.refreshWidgets()
    } catch {
      /* ignore if native plugin is unavailable */
    }
  }
}
