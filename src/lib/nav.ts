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
  'home' | 'agenda' | 'pomodoro' | 'subjects' | 'notes' | 'motivation' | 'settings'

export const NAV_ITEMS: { id: PageId; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Inicio', icon: Home },
  { id: 'agenda', label: 'Agenda', icon: CalendarDays },
  { id: 'pomodoro', label: 'Pomodoro', icon: Timer },
  { id: 'subjects', label: 'Asignaturas', icon: BookOpen },
  { id: 'notes', label: 'Notas', icon: NotebookPen },
  { id: 'motivation', label: 'Motivación', icon: Heart },
  { id: 'settings', label: 'Ajustes', icon: Settings }
]
