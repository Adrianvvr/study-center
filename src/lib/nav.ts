import {
  BookOpen,
  CalendarDays,
  Heart,
  Home,
  NotebookPen,
  Settings,
  Timer,
  type LucideIcon
} from 'lucide-react'

export type PageId =
  'home' | 'subjects' | 'notes' | 'agenda' | 'pomodoro' | 'motivation' | 'settings'

export interface NavItem {
  id: PageId
  label: string
  icon: LucideIcon
  group: 'study' | 'extra'
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Inicio', icon: Home, group: 'study' },
  { id: 'subjects', label: 'Asignaturas', icon: BookOpen, group: 'study' },
  { id: 'notes', label: 'Notas', icon: NotebookPen, group: 'study' },
  { id: 'agenda', label: 'Agenda', icon: CalendarDays, group: 'study' },
  { id: 'pomodoro', label: 'Pomodoro', icon: Timer, group: 'study' },
  { id: 'motivation', label: 'Motivación', icon: Heart, group: 'extra' },
  { id: 'settings', label: 'Ajustes', icon: Settings, group: 'extra' }
]
