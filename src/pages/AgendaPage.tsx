import { memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Bell,
  Calendar as CalendarIcon,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  Expand,
  GraduationCap,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X
} from 'lucide-react'
import type { AgendaTask, Reminder } from '../shared/types'
import { useData } from '../context/DataContext'
import { daysLabel, daysLeft, formatFullDate, formatMinutes, localDateStr } from '../lib/dates'
import { isExamReminder } from '../lib/exams'
import { useDialogA11y } from '../hooks/useDialogA11y'

type ViewMode = 'month' | 'week' | 'list'

const WEEKDAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre'
]

interface DayCell {
  iso: string
  day: number
  month: number
  year: number
  weekdayIdx: number // 0 = Lun .. 6 = Dom
  inMonth: boolean
  isToday: boolean
  isWeekend: boolean
}

function makeIso(y: number, m0: number, d: number): string {
  return `${y}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function parseIso(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.split('-').map(Number)
  return { year: y, month: (m || 1) - 1, day: d || 1 }
}

/** Convierte getDay() (0=Dom..6=Sáb) a índice lunes-primero (0=Lun..6=Dom). */
function mondayIndex(jsDay: number): number {
  return (jsDay + 6) % 7
}

function buildMonthGrid(year: number, month: number, todayIso: string): DayCell[] {
  const first = new Date(year, month, 1)
  const startOffset = mondayIndex(first.getDay())
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7

  const cells: DayCell[] = []
  for (let i = 0; i < totalCells; i++) {
    const dt = new Date(year, month, 1 - startOffset + i)
    const y = dt.getFullYear()
    const m = dt.getMonth()
    const d = dt.getDate()
    const iso = makeIso(y, m, d)
    const wIdx = mondayIndex(dt.getDay())
    cells.push({
      iso,
      day: d,
      month: m,
      year: y,
      weekdayIdx: wIdx,
      inMonth: m === month && y === year,
      isToday: iso === todayIso,
      isWeekend: wIdx >= 5
    })
  }
  return cells
}

function buildWeekCells(anchorIso: string, activeMonth: number, todayIso: string): DayCell[] {
  const { year, month, day } = parseIso(anchorIso)
  const anchor = new Date(year, month, day)
  const offset = mondayIndex(anchor.getDay())
  const cells: DayCell[] = []
  for (let i = 0; i < 7; i++) {
    const dt = new Date(year, month, day - offset + i)
    const y = dt.getFullYear()
    const m = dt.getMonth()
    const d = dt.getDate()
    const iso = makeIso(y, m, d)
    cells.push({
      iso,
      day: d,
      month: m,
      year: y,
      weekdayIdx: i,
      inMonth: m === activeMonth,
      isToday: iso === todayIso,
      isWeekend: i >= 5
    })
  }
  return cells
}

/** Extrae una línea candidata a examen escrita en texto libre si aún no está vinculada. */
function detectUnlinkedExamLine(text: string, dayReminders: Reminder[]): string | null {
  if (!text.trim()) return null
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  for (const line of lines) {
    if (/\b(examen|ex[aá]menes|parcial|convocatoria)\b/i.test(line)) {
      const clean = line.replace(/^[-*•]\s*/, '').slice(0, 80)
      const exists = dayReminders.some((r) => r.title.trim().toLowerCase() === clean.toLowerCase())
      if (!exists) return clean
    }
  }
  return null
}

/**
 * Área de texto diaria aislada para que escribir en la cuadrícula mensual o de lista
 * tenga latencia cero sin repintar las 35–42 celdas en cada pulsación de tecla.
 */
const DayNoteTextarea = memo(function DayNoteTextarea({
  iso,
  value,
  placeholder,
  ariaLabel,
  rows,
  className,
  onFocusDay,
  onCommit
}: {
  iso: string
  value: string
  placeholder?: string
  ariaLabel?: string
  rows?: number
  className?: string
  onFocusDay: (iso: string) => void
  onCommit: (iso: string, text: string) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(value)
  const focusedRef = useRef(false)
  const dirtyRef = useRef(false)
  const latestRef = useRef({ iso, draft, onCommit })

  useEffect(() => {
    latestRef.current = { iso, draft, onCommit }
  })

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(value)
    }
  }, [value, iso])

  useEffect(() => {
    if (!dirtyRef.current) return
    const t = setTimeout(() => {
      dirtyRef.current = false
      onCommit(iso, draft)
    }, 140)
    return () => clearTimeout(t)
  }, [draft, iso, onCommit])

  useEffect(() => {
    return () => {
      if (dirtyRef.current) {
        dirtyRef.current = false
        latestRef.current.onCommit(latestRef.current.iso, latestRef.current.draft)
      }
    }
  }, [])

  return (
    <textarea
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      rows={rows}
      onFocus={() => {
        focusedRef.current = true
        onFocusDay(iso)
      }}
      onBlur={() => {
        focusedRef.current = false
        if (dirtyRef.current) {
          dirtyRef.current = false
          onCommit(iso, draft)
        }
      }}
      onChange={(e) => {
        dirtyRef.current = true
        setDraft(e.target.value)
      }}
      className={className}
    />
  )
})

export default function AgendaPage(): React.JSX.Element {
  const { subjects, reminders, sessions, agenda, addReminder, updateReminder, updateAgendaDay } =
    useData()

  const todayIso = localDateStr()
  const initialParsed = parseIso(todayIso)

  const [year, setYear] = useState(initialParsed.year)
  const [yearDraft, setYearDraft] = useState<string | null>(null)
  const [month, setMonth] = useState(initialParsed.month) // 0-11
  const [selectedIso, setSelectedIso] = useState<string>(todayIso)
  const [viewMode, setViewMode] = useState<ViewMode>('month')
  const [subjectFilter, setSubjectFilter] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [onlyActiveInList, setOnlyActiveInList] = useState(false)

  // Modal de detalle del día / creación rápida de examen
  const [detailIso, setDetailIso] = useState<string | null>(null)
  const [quickExamOpenFor, setQuickExamOpenFor] = useState<string | null>(null)
  const [dragOverIso, setDragOverIso] = useState<string | null>(null)
  const [quickTaskDrafts, setQuickTaskDrafts] = useState<Record<string, string>>({})
  const todayListRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (viewMode !== 'list') return
    const id = requestAnimationFrame(() => {
      todayListRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
    return () => cancelAnimationFrame(id)
  }, [viewMode, year, month])

  const subjectById = useMemo(() => {
    const map = new Map<string, (typeof subjects)[number]>()
    for (const s of subjects) map.set(s.id, s)
    return map
  }, [subjects])

  // Agrupar recordatorios y exámenes por fecha 'YYYY-MM-DD'
  const remindersByDate = useMemo(() => {
    const map = new Map<string, Reminder[]>()
    const q = query.trim().toLowerCase()
    for (const r of reminders) {
      if (!r.date) continue
      if (subjectFilter !== 'all' && r.subjectId !== subjectFilter) continue
      if (q && !r.title.toLowerCase().includes(q)) continue
      const list = map.get(r.date) ?? []
      list.push(r)
      map.set(r.date, list)
    }
    for (const [k, list] of map.entries()) {
      list.sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1
        const aEx = isExamReminder(a)
        const bEx = isExamReminder(b)
        if (aEx !== bEx) return aEx ? -1 : 1
        return (a.time ?? '99:99').localeCompare(b.time ?? '99:99')
      })
      map.set(k, list)
    }
    return map
  }, [reminders, subjectFilter, query])

  // Minutos de Pomodoro estudiados por fecha
  const minutesByDate = useMemo(() => {
    const map = new Map<string, number>()
    for (const s of sessions) {
      if (subjectFilter !== 'all' && s.subjectId !== subjectFilter) continue
      map.set(s.date, (map.get(s.date) ?? 0) + s.minutes)
    }
    return map
  }, [sessions, subjectFilter])

  const monthGrid = useMemo(() => buildMonthGrid(year, month, todayIso), [year, month, todayIso])
  const onlyMonthCells = useMemo(() => monthGrid.filter((c) => c.inMonth), [monthGrid])
  const weekCells = useMemo(
    () => buildWeekCells(selectedIso, month, todayIso),
    [selectedIso, month, todayIso]
  )

  // Agrupar las celdas del mes en semanas (bloques de 7 días Lunes-Domingo) para navegar entre semanas
  const monthWeeks = useMemo(() => {
    const weeks: DayCell[][] = []
    for (let i = 0; i < monthGrid.length; i += 7) {
      weeks.push(monthGrid.slice(i, i + 7))
    }
    return weeks
  }, [monthGrid])

  const activeWeekIdx = useMemo(() => {
    const idx = monthWeeks.findIndex((w) => w.some((c) => c.iso === selectedIso))
    return idx >= 0 ? idx : 0
  }, [monthWeeks, selectedIso])

  const weekRangeLabel = useMemo(() => {
    if (weekCells.length < 7) return ''
    const first = weekCells[0]
    const last = weekCells[6]
    if (first.month === last.month) {
      return `${first.day} – ${last.day} de ${MONTH_NAMES[first.month]}`
    }
    return `${first.day} ${MONTH_NAMES[first.month].slice(0, 3)} – ${last.day} ${MONTH_NAMES[last.month].slice(0, 3)}`
  }, [weekCells])

  // Métricas reales del mes visible
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`
  const monthStats = useMemo(() => {
    let examsCount = 0
    let pendingReminders = 0
    for (const r of reminders) {
      if (!r.date?.startsWith(monthPrefix)) continue
      if (subjectFilter !== 'all' && r.subjectId !== subjectFilter) continue
      if (isExamReminder(r)) examsCount++
      else if (!r.done) pendingReminders++
    }
    let plannedDays = 0
    for (const [iso, entry] of Object.entries(agenda)) {
      if (!iso.startsWith(monthPrefix)) continue
      if (entry.text?.trim() || (entry.tasks?.length ?? 0) > 0) plannedDays++
    }
    let studiedMinutes = 0
    for (const s of sessions) {
      if (!s.date.startsWith(monthPrefix)) continue
      if (subjectFilter !== 'all' && s.subjectId !== subjectFilter) continue
      studiedMinutes += s.minutes
    }
    return { examsCount, pendingReminders, plannedDays, studiedMinutes }
  }, [reminders, agenda, sessions, monthPrefix, subjectFilter])

  // Próximos exámenes globales (para saltar rápido a cualquier examen futuro)
  const upcomingGlobalExams = useMemo(() => {
    return reminders
      .filter(
        (r) =>
          isExamReminder(r) &&
          !r.done &&
          (subjectFilter === 'all' || r.subjectId === subjectFilter) &&
          (daysLeft(r.date) ?? -1) >= 0
      )
      .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
      .slice(0, 5)
  }, [reminders, subjectFilter])

  // Sincronizar mes/año y mantener selectedIso dentro del mes elegido para no perder contexto entre vistas
  const applyMonthYear = (nextYear: number, nextMonth: number): void => {
    setYear(nextYear)
    setMonth(nextMonth)
    const cur = parseIso(selectedIso)
    if (cur.year === nextYear && cur.month === nextMonth) return
    const todayP = parseIso(todayIso)
    if (todayP.year === nextYear && todayP.month === nextMonth) {
      setSelectedIso(todayIso)
    } else {
      const maxDay = new Date(nextYear, nextMonth + 1, 0).getDate()
      setSelectedIso(makeIso(nextYear, nextMonth, Math.min(cur.day, maxDay)))
    }
  }

  // Navegación por meses
  const goPrevMonth = (): void => {
    if (month === 0) applyMonthYear(year - 1, 11)
    else applyMonthYear(year, month - 1)
  }

  const goNextMonth = (): void => {
    if (month === 11) applyMonthYear(year + 1, 0)
    else applyMonthYear(year, month + 1)
  }

  // Navegación por semanas (-1 = semana anterior, +1 = semana siguiente)
  const stepWeek = (deltaWeeks: number): void => {
    const { year: y, month: m, day: d } = parseIso(selectedIso)
    const target = new Date(y, m, d + deltaWeeks * 7)
    const iso = makeIso(target.getFullYear(), target.getMonth(), target.getDate())
    setSelectedIso(iso)
    setYear(target.getFullYear())
    setMonth(target.getMonth())
  }

  const goToday = (): void => {
    const p = parseIso(todayIso)
    setYear(p.year)
    setMonth(p.month)
    setSelectedIso(todayIso)
  }

  const jumpToDate = (iso: string, openDetail = false): void => {
    const p = parseIso(iso)
    setYear(p.year)
    setMonth(p.month)
    setSelectedIso(iso)
    if (openDetail) setDetailIso(iso)
  }

  const addQuickTask = (iso: string, text?: string): void => {
    const raw = (text ?? quickTaskDrafts[iso] ?? '').trim()
    if (!raw) return
    const item: AgendaTask = {
      id: crypto.randomUUID(),
      text: raw,
      done: false
    }
    updateAgendaDay(iso, (prev) => ({ tasks: [...(prev.tasks ?? []), item] }))
    setQuickTaskDrafts((prev) => ({ ...prev, [iso]: '' }))
  }

  const toggleQuickTask = (iso: string, taskId: string): void => {
    updateAgendaDay(iso, (prev) => ({
      tasks: (prev.tasks ?? []).map((x) => (x.id === taskId ? { ...x, done: !x.done } : x))
    }))
  }

  const deleteQuickTask = (iso: string, taskId: string): void => {
    updateAgendaDay(iso, (prev) => ({
      tasks: (prev.tasks ?? []).filter((x) => x.id !== taskId)
    }))
  }

  const handleDropReminder = (e: React.DragEvent, targetIso: string): void => {
    e.preventDefault()
    setDragOverIso(null)
    const reminderId = e.dataTransfer.getData('text/study-reminder-id')
    if (reminderId) {
      updateReminder(reminderId, { date: targetIso })
    }
  }

  const matchesSearch = (iso: string): boolean => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    const entry = agenda[iso]
    if (entry?.text?.toLowerCase().includes(q)) return true
    if (entry?.tasks?.some((t) => t.text.toLowerCase().includes(q))) return true
    if ((remindersByDate.get(iso)?.length ?? 0) > 0) return true
    return false
  }

  const promoteLineToExam = (iso: string, lineTitle: string): void => {
    addReminder({
      title: lineTitle,
      date: iso,
      time: null,
      isExam: true,
      subjectId: subjectFilter !== 'all' ? subjectFilter : null
    })
  }

  const commitDayNote = useMemo(
    () =>
      (iso: string, nextText: string): void => {
        updateAgendaDay(iso, { text: nextText })
      },
    [updateAgendaDay]
  )

  return (
    <div className="space-y-4 pb-24">
      {/* ── Cabecera principal de la Agenda ───────────────────────────────── */}
      <header className="glass flex flex-col gap-3 p-3.5 sm:p-4 lg:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 lg:gap-3">
          {/* Selector de mes y año + Navegación de semanas */}
          <div className="flex flex-wrap items-center gap-1.5 lg:gap-2">
            <div className="flex items-center rounded-xl border border-line bg-surface-strong p-0.5">
              <button
                type="button"
                onClick={goPrevMonth}
                title="Mes anterior"
                aria-label="Mes anterior"
                className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink lg:p-1.5"
              >
                <ChevronLeft size={16} />
              </button>
              <div className="flex items-center gap-1 px-1.5 lg:gap-1.5 lg:px-2.5">
                <select
                  value={month}
                  onChange={(e) => applyMonthYear(year, Number(e.target.value))}
                  aria-label="Seleccionar mes"
                  className="cursor-pointer bg-transparent text-sm font-bold text-ink outline-none lg:text-base xl:text-lg"
                >
                  {MONTH_NAMES.map((mName, idx) => (
                    <option key={mName} value={idx} className="bg-surface-strong text-ink">
                      {mName}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={yearDraft ?? String(year)}
                  min={2000}
                  max={2100}
                  onFocus={(e) => {
                    setYearDraft(String(year))
                    e.currentTarget.select()
                  }}
                  onChange={(e) => {
                    const raw = e.target.value
                    setYearDraft(raw)
                    const y = Number(raw)
                    if (raw.trim() !== '' && Number.isInteger(y) && y >= 2000 && y <= 2100) {
                      applyMonthYear(y, month)
                    }
                  }}
                  onBlur={() => {
                    if (yearDraft !== null && yearDraft.trim() !== '') {
                      const y = Math.round(Number(yearDraft))
                      if (Number.isFinite(y)) {
                        applyMonthYear(Math.min(2100, Math.max(2000, y)), month)
                      }
                    }
                    setYearDraft(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                    else if (e.key === 'Escape') {
                      setYearDraft(null)
                      e.currentTarget.blur()
                    }
                  }}
                  aria-label="Año"
                  className="w-13 rounded-sm bg-transparent text-sm font-bold text-accent-strong outline-none focus:bg-accent-soft/50 lg:w-15 lg:text-base xl:text-lg"
                />
              </div>
              <button
                type="button"
                onClick={goNextMonth}
                title="Mes siguiente"
                aria-label="Mes siguiente"
                className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink lg:p-1.5"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            {/* Navegador de semanas (en vista semanal ya tiene su barra dedicada abajo) */}
            {viewMode !== 'week' && (
              <div className="flex items-center rounded-xl border border-line bg-surface-strong p-0.5">
                <button
                  type="button"
                  onClick={() => stepWeek(-1)}
                  title="Semana anterior"
                  aria-label="Semana anterior"
                  className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink lg:p-1.5"
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('week')}
                  title="Ver esta semana en detalle"
                  className="px-2 text-[11px] font-semibold whitespace-nowrap text-ink hover:text-accent-strong lg:px-2.5 lg:text-xs"
                >
                  <span>Sem. {activeWeekIdx + 1}</span>
                  <span className="hidden xl:inline">: {weekRangeLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => stepWeek(1)}
                  title="Semana siguiente"
                  aria-label="Semana siguiente"
                  className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink lg:p-1.5"
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={goToday}
              className="rounded-xl border border-line bg-surface-strong px-2.5 py-1.5 text-xs font-semibold text-ink transition hover:border-accent hover:text-accent-strong lg:px-3"
            >
              Hoy
            </button>
          </div>

          {/* Controles de vista, búsqueda, filtro y botón rápido de examen */}
          <div className="flex flex-wrap items-center gap-1.5 lg:gap-2">
            <div className="relative">
              <Search
                size={13}
                className="pointer-events-none absolute top-2.5 left-2.5 text-muted"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar…"
                aria-label="Buscar en la agenda"
                className="w-32 rounded-xl border border-line bg-surface-strong py-1.5 pr-6 pl-7 text-xs outline-none focus:border-accent lg:w-40 xl:w-48"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute top-2 right-2 text-muted hover:text-ink"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Filtrar por asignatura"
              className="max-w-34 rounded-xl border border-line bg-surface-strong px-2 py-1.5 text-xs outline-none focus:border-accent lg:max-w-44 lg:px-2.5"
            >
              <option value="all">Asignaturas (todas)</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            {/* Conmutador Mes / Semana / Lista */}
            <div
              role="group"
              aria-label="Modo de vista de la agenda"
              className="flex rounded-xl border border-line bg-surface-strong p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode('month')}
                title="Vista mensual completa"
                aria-pressed={viewMode === 'month'}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition lg:px-2.5 ${
                  viewMode === 'month' ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
                }`}
              >
                <LayoutGrid size={13} />
                <span className="hidden sm:inline">Mes</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('week')}
                title="Vista semanal amplia"
                aria-pressed={viewMode === 'week'}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition lg:px-2.5 ${
                  viewMode === 'week' ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
                }`}
              >
                <Columns3 size={13} />
                <span className="hidden sm:inline">Semana</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                title="Vista de lista día a día"
                aria-pressed={viewMode === 'list'}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition lg:px-2.5 ${
                  viewMode === 'list' ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
                }`}
              >
                <List size={13} />
                <span className="hidden sm:inline">Lista</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setQuickExamOpenFor(selectedIso)}
              className="flex shrink-0 items-center gap-1 rounded-xl bg-accent px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-bg shadow-xs transition hover:opacity-90 lg:gap-1.5 lg:px-3.5"
            >
              <GraduationCap size={14} />
              <span>+ Examen</span>
            </button>
          </div>
        </div>

        {/* Barra de resumen mensual y próximos exámenes vinculados con Recordatorios */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-muted">
            <span className="flex items-center gap-1.5">
              <GraduationCap size={14} className="text-accent-strong" />
              <strong className="text-ink">{monthStats.examsCount}</strong>{' '}
              {monthStats.examsCount === 1 ? 'examen' : 'exámenes'} este mes
            </span>
            <span>·</span>
            <span className="flex items-center gap-1.5">
              <Bell size={13} className="text-accent-strong" />
              <strong className="text-ink">{monthStats.pendingReminders}</strong>{' '}
              {monthStats.pendingReminders === 1
                ? 'entrega/recordatorio'
                : 'entregas/recordatorios'}
            </span>
            <span>·</span>
            <span className="flex items-center gap-1.5">
              <CalendarDays size={13} className="text-accent-strong" />
              <strong className="text-ink">{monthStats.plannedDays}</strong>{' '}
              {monthStats.plannedDays === 1 ? 'día con notas' : 'días con notas'}
            </span>
            {monthStats.studiedMinutes > 0 && (
              <>
                <span>·</span>
                <span className="flex items-center gap-1.5">
                  <Clock size={13} className="text-accent-strong" />
                  <strong className="text-ink">
                    {formatMinutes(monthStats.studiedMinutes)}
                  </strong>{' '}
                  estudiadas
                </span>
              </>
            )}
          </div>

          {/* Tira de próximos exámenes para saltar en 1 clic */}
          {upcomingGlobalExams.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted">Próximos:</span>
              {upcomingGlobalExams.map((ex) => {
                const sub = ex.subjectId ? subjectById.get(ex.subjectId) : undefined
                const d = daysLeft(ex.date) ?? 0
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => ex.date && jumpToDate(ex.date, true)}
                    title="Ir al día de este examen"
                    className="flex items-center gap-1.5 rounded-full border border-line bg-surface-strong px-2.5 py-0.5 text-[11px] transition hover:border-accent"
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: sub?.color ?? 'var(--accent-strong)' }}
                    />
                    <span className="max-w-32 truncate font-medium text-ink">{ex.title}</span>
                    <span className="text-muted">({daysLabel(d)})</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </header>

      {/* ── VISTA MENSUAL (Cuadrícula Lunes a Domingo con espacio de texto en cada día) ── */}
      {viewMode === 'month' && (
        <section className="glass overflow-hidden p-3 sm:p-4">
          {/* Cabecera L–D en pantallas medianas/grandes */}
          <div className="mb-2 hidden grid-cols-7 gap-1.5 md:grid lg:gap-2">
            {WEEKDAY_SHORT.map((w, idx) => (
              <div
                key={w}
                className={`px-1 py-1 text-center text-xs font-semibold tracking-wide uppercase ${
                  idx >= 5 ? 'text-accent-strong/80' : 'text-muted'
                }`}
              >
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 md:grid-cols-7 lg:gap-2">
            {monthGrid.map((cell) => {
              // En móvil (<md), ocultar celdas de relleno fuera del mes para no confundir
              const dayRems = remindersByDate.get(cell.iso) ?? []
              const entry = agenda[cell.iso]
              const text = entry?.text ?? ''
              const tasks = entry?.tasks ?? []
              const studied = minutesByDate.get(cell.iso) ?? 0
              const visibleBySearch = matchesSearch(cell.iso)
              const unlinkedExam = cell.inMonth ? detectUnlinkedExamLine(text, dayRems) : null
              const selected = selectedIso === cell.iso
              const isDragTarget = dragOverIso === cell.iso

              return (
                <div
                  key={cell.iso}
                  onClick={() => setSelectedIso(cell.iso)}
                  onDragOver={(e) => {
                    e.preventDefault()
                    if (dragOverIso !== cell.iso) setDragOverIso(cell.iso)
                  }}
                  onDragLeave={() => {
                    if (dragOverIso === cell.iso) setDragOverIso(null)
                  }}
                  onDrop={(e) => handleDropReminder(e, cell.iso)}
                  className={`${!cell.inMonth ? 'hidden md:flex md:opacity-45 hover:md:opacity-85' : 'flex'} group min-h-40 min-w-0 flex-col overflow-hidden rounded-xl border p-1.5 transition lg:p-2 ${
                    isDragTarget
                      ? 'border-accent ring-2 ring-accent bg-accent-soft/40'
                      : cell.isToday
                        ? 'border-accent ring-2 ring-accent/60 bg-accent-soft/35 shadow-sm'
                        : selected
                          ? 'border-accent/80 bg-surface-strong/85'
                          : cell.isWeekend
                            ? 'border-line/70 bg-surface-strong/40'
                            : 'border-line/80 bg-surface-strong/65 hover:border-accent/50'
                  } ${!visibleBySearch ? 'opacity-30' : ''}`}
                >
                  {/* Fila superior del día: número + acciones rápidas */}
                  <div className="mb-1.5 flex items-center justify-between gap-1">
                    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
                      <span
                        className={`flex h-5.5 min-w-5.5 shrink-0 items-center justify-center rounded-full px-1 text-[11px] font-bold lg:h-6 lg:min-w-6 lg:px-1.5 lg:text-xs ${
                          cell.isToday
                            ? 'bg-accent text-bg shadow-xs ring-2 ring-accent/30'
                            : cell.isWeekend
                              ? 'text-accent-strong'
                              : 'text-ink'
                        }`}
                      >
                        {cell.day}
                      </span>
                      <span className="text-[11px] font-medium text-muted md:hidden">
                        {WEEKDAY_SHORT[cell.weekdayIdx]}
                      </span>
                      {cell.isToday && (
                        <span className="shrink-0 rounded-full bg-accent px-1.5 py-0.2 text-[9px] font-bold tracking-wide text-bg uppercase shadow-2xs">
                          Hoy
                        </span>
                      )}
                      {studied > 0 && (
                        <span
                          title={`Estudiado este día: ${formatMinutes(studied)}`}
                          className="truncate rounded-md bg-accent-soft/70 px-1 py-0.2 text-[9px] font-medium text-accent-strong"
                        >
                          ⏱ {formatMinutes(studied)}
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelectedIso(cell.iso)
                          setQuickExamOpenFor(cell.iso)
                        }}
                        title="Añadir examen o recordatorio este día"
                        aria-label={`Añadir examen el ${cell.day}`}
                        className="rounded-md p-1 text-muted transition hover:bg-accent-soft hover:text-accent-strong"
                      >
                        <GraduationCap size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelectedIso(cell.iso)
                          setDetailIso(cell.iso)
                        }}
                        title="Ampliar y gestionar este día"
                        aria-label={`Abrir detalle del día ${cell.day}`}
                        className="rounded-md p-1 text-muted transition hover:bg-accent-soft hover:text-ink"
                      >
                        <Expand size={11} />
                      </button>
                    </div>
                  </div>

                  {/* Exámenes y recordatorios vinculados con Recordatorios */}
                  {dayRems.length > 0 && (
                    <div className="mb-1.5 space-y-1">
                      {dayRems.map((r) => {
                        const exam = isExamReminder(r)
                        const sub = r.subjectId ? subjectById.get(r.subjectId) : undefined
                        return (
                          <div
                            key={r.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/study-reminder-id', r.id)
                              e.dataTransfer.effectAllowed = 'move'
                            }}
                            onClick={(e) => {
                              e.stopPropagation()
                              setSelectedIso(cell.iso)
                              setDetailIso(cell.iso)
                            }}
                            title={`${exam ? 'Examen' : 'Recordatorio'}: ${r.title}${sub ? ` (${sub.name})` : ''} — Clic para editar o arrastra a otro día`}
                            style={
                              exam
                                ? {
                                    borderLeftColor: sub?.color ?? 'var(--accent-strong)'
                                  }
                                : undefined
                            }
                            className={`flex cursor-pointer items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] leading-tight transition ${
                              exam
                                ? 'border border-line/70 border-l-3 bg-accent-soft/80 font-semibold text-ink hover:bg-accent-soft'
                                : 'bg-surface/90 text-ink hover:bg-accent-soft/50'
                            } ${r.done ? 'opacity-55 line-through' : ''}`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                updateReminder(r.id, { done: !r.done })
                              }}
                              aria-label={`${r.done ? 'Marcar pendiente' : 'Marcar completado'}: ${r.title}`}
                              className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border ${
                                r.done
                                  ? 'border-accent bg-accent text-bg'
                                  : 'border-muted/60 hover:border-accent'
                              }`}
                            >
                              {r.done && <Check size={9} />}
                            </button>
                            {exam ? (
                              <GraduationCap size={11} className="shrink-0 text-accent-strong" />
                            ) : (
                              sub && (
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ background: sub.color }}
                                />
                              )
                            )}
                            <span className="min-w-0 flex-1 truncate">
                              {r.time ? `${r.time} ` : ''}
                              {r.title}
                            </span>
                            {r.grade !== null && r.grade !== undefined && (
                              <span className="shrink-0 rounded bg-accent px-1 text-[9px] font-bold text-bg">
                                {r.grade}
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* Mini tareas/objetivos propios del día */}
                  {tasks.length > 0 && (
                    <div className="mb-1 space-y-0.5">
                      {tasks.slice(0, 4).map((t) => (
                        <div
                          key={t.id}
                          className="group/task flex items-center justify-between gap-1 text-[11px] leading-snug"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              toggleQuickTask(cell.iso, t.id)
                            }}
                            aria-pressed={t.done}
                            className={`flex min-w-0 flex-1 items-center gap-1 text-left ${
                              t.done ? 'text-muted line-through' : 'text-ink'
                            }`}
                          >
                            <span
                              className={`flex h-3 w-3 shrink-0 items-center justify-center rounded border ${
                                t.done ? 'border-accent bg-accent text-bg' : 'border-line'
                              }`}
                            >
                              {t.done && <Check size={8} />}
                            </span>
                            <span className="truncate">{t.text}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              deleteQuickTask(cell.iso, t.id)
                            }}
                            title="Quitar tarea"
                            aria-label={`Quitar tarea: ${t.text}`}
                            className="shrink-0 text-muted opacity-0 transition group-hover/task:opacity-100 hover:text-red-400 focus-visible:opacity-100"
                          >
                            <X size={10} />
                          </button>
                        </div>
                      ))}
                      {tasks.length > 4 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setDetailIso(cell.iso)
                          }}
                          className="text-[10px] font-medium text-accent-strong hover:underline"
                        >
                          +{tasks.length - 4} tarea(s) más…
                        </button>
                      )}
                    </div>
                  )}

                  {/* Espacio de texto libre / nota rápida directo del día (placeholder solo en hoy/selección/hover para limpiar la vista) */}
                  <DayNoteTextarea
                    iso={cell.iso}
                    value={text}
                    onFocusDay={setSelectedIso}
                    onCommit={commitDayNote}
                    placeholder={cell.inMonth ? 'Nota rápida o plan…' : ''}
                    ariaLabel={`Notas de agenda para el ${formatFullDate(cell.iso)}`}
                    rows={3}
                    className={`min-h-14 w-full flex-1 resize-none rounded-lg border border-transparent bg-bg/25 px-2 py-1.5 text-xs leading-relaxed text-ink outline-none transition hover:bg-bg/40 focus:border-accent/60 focus:bg-surface-strong ${
                      cell.isToday || selected
                        ? 'placeholder:opacity-70'
                        : 'placeholder:opacity-0 group-hover:placeholder:opacity-55 focus:placeholder:opacity-70'
                    }`}
                  />

                  {/* Añadir tarea/objetivo rápido desde la vista mensual */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      addQuickTask(cell.iso)
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="mt-1"
                  >
                    <input
                      value={quickTaskDrafts[cell.iso] ?? ''}
                      onFocus={() => setSelectedIso(cell.iso)}
                      onChange={(e) =>
                        setQuickTaskDrafts((prev) => ({ ...prev, [cell.iso]: e.target.value }))
                      }
                      placeholder="+ Tarea rápida…"
                      aria-label={`Añadir tarea rápida el ${formatFullDate(cell.iso)}`}
                      className={`w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-[10px] text-ink outline-none hover:bg-bg/25 focus:border-line focus:bg-surface-strong ${
                        cell.isToday || selected
                          ? 'placeholder:opacity-65'
                          : 'placeholder:opacity-0 group-hover:placeholder:opacity-55 focus:placeholder:opacity-65'
                      }`}
                    />
                  </form>

                  {/* Sugerencia inteligente en 1 clic si escribe "Examen..." en el texto */}
                  {unlinkedExam && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        promoteLineToExam(cell.iso, unlinkedExam)
                      }}
                      title="Crear examen vinculado en Recordatorios con este texto"
                      className="mt-1 flex items-center justify-center gap-1 rounded-lg bg-accent-soft px-2 py-1 text-[10px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
                    >
                      <Sparkles size={10} /> Vincular «{unlinkedExam}» a Exámenes
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* ── VISTA SEMANAL (Con navegador de semanas completo y 7 columnas amplias) ── */}
      {viewMode === 'week' && (
        <div className="space-y-3">
          {/* Barra dedicada de navegación entre semanas del mes */}
          <div className="glass flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 lg:px-4 lg:py-3">
            <div className="flex items-center gap-1.5 lg:gap-2">
              <button
                type="button"
                onClick={() => stepWeek(-1)}
                className="flex items-center gap-1 rounded-xl border border-line bg-surface-strong px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-accent hover:text-accent-strong lg:px-3"
              >
                <ChevronLeft size={14} />
                <span className="hidden lg:inline">Semana anterior</span>
                <span className="lg:hidden">Anterior</span>
              </button>
              <span className="px-1.5 text-xs font-bold text-ink sm:text-sm">
                Semana {activeWeekIdx + 1} · {weekRangeLabel}
              </span>
              <button
                type="button"
                onClick={() => stepWeek(1)}
                className="flex items-center gap-1 rounded-xl border border-line bg-surface-strong px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-accent hover:text-accent-strong lg:px-3"
              >
                <span className="hidden lg:inline">Semana siguiente</span>
                <span className="lg:hidden">Siguiente</span>
                <ChevronRight size={14} />
              </button>
            </div>

            {/* Selector directo de todas las semanas del mes actual */}
            <div className="flex flex-wrap items-center gap-1 lg:gap-1.5">
              {monthWeeks.map((w, idx) => {
                const first = w[0]
                const last = w[6]
                const isActive = idx === activeWeekIdx
                const label = `${first.day} ${MONTH_NAMES[first.month].slice(0, 3)}–${last.day} ${MONTH_NAMES[last.month].slice(0, 3)}`
                return (
                  <button
                    key={first.iso}
                    type="button"
                    onClick={() => {
                      const inMonthDay = w.find((c) => c.inMonth) ?? w[0]
                      setSelectedIso(inMonthDay.iso)
                    }}
                    aria-pressed={isActive}
                    title={`Semana ${idx + 1} (${label})`}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition lg:px-2.5 ${
                      isActive
                        ? 'bg-accent text-bg shadow-xs'
                        : 'border border-line/70 bg-surface-strong text-muted hover:border-accent hover:text-ink'
                    }`}
                  >
                    Sem {idx + 1} <span className="hidden opacity-80 2xl:inline">({label})</span>
                  </button>
                )
              })}
            </div>
          </div>

          <section className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 md:grid-cols-7 lg:gap-2 xl:gap-3">
            {weekCells.map((cell) => {
              const dayRems = remindersByDate.get(cell.iso) ?? []
              const entry = agenda[cell.iso]
              const text = entry?.text ?? ''
              const tasks = entry?.tasks ?? []
              const studied = minutesByDate.get(cell.iso) ?? 0
              const visibleBySearch = matchesSearch(cell.iso)
              const unlinkedExam = detectUnlinkedExamLine(text, dayRems)

              return (
                <div
                  key={cell.iso}
                  onClick={() => setSelectedIso(cell.iso)}
                  onDragOver={(e) => {
                    e.preventDefault()
                    if (dragOverIso !== cell.iso) setDragOverIso(cell.iso)
                  }}
                  onDragLeave={() => {
                    if (dragOverIso === cell.iso) setDragOverIso(null)
                  }}
                  onDrop={(e) => handleDropReminder(e, cell.iso)}
                  className={`glass flex min-h-96 min-w-0 flex-col overflow-hidden p-2 transition lg:p-2.5 xl:p-3 ${
                    cell.isToday
                      ? 'border-accent bg-accent-soft/30 ring-2 ring-accent/60 shadow-sm'
                      : selectedIso === cell.iso
                        ? 'border-accent/80'
                        : ''
                  } ${dragOverIso === cell.iso ? 'ring-2 ring-accent' : ''} ${
                    !visibleBySearch ? 'opacity-35' : ''
                  }`}
                >
                  <div className="mb-2 border-b border-line/60 pb-2">
                    <div className="flex items-center justify-between gap-1">
                      <span className="flex min-w-0 items-center gap-1">
                        <span className="text-[10px] font-semibold tracking-wide text-muted uppercase xl:text-[11px]">
                          {WEEKDAY_SHORT[cell.weekdayIdx]}
                        </span>
                        {cell.isToday && (
                          <span className="rounded-full bg-accent px-1.5 py-0.2 text-[9px] font-bold text-bg shadow-2xs uppercase tracking-wide">
                            Hoy
                          </span>
                        )}
                      </span>
                      <div className="flex shrink-0 items-center gap-0.5 xl:gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedIso(cell.iso)
                            setQuickExamOpenFor(cell.iso)
                          }}
                          title="Añadir examen o recordatorio"
                          aria-label={`Añadir examen o recordatorio el ${formatFullDate(cell.iso)}`}
                          className="rounded-md bg-accent-soft p-1 text-accent-strong transition hover:bg-accent hover:text-bg xl:rounded-lg xl:p-1.5"
                        >
                          <GraduationCap size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedIso(cell.iso)
                            setDetailIso(cell.iso)
                          }}
                          title="Abrir vista completa del día"
                          aria-label={`Abrir detalle del ${formatFullDate(cell.iso)}`}
                          className="rounded-md bg-surface p-1 text-muted transition hover:text-ink xl:rounded-lg xl:p-1.5"
                        >
                          <Expand size={12} />
                        </button>
                      </div>
                    </div>
                    <p className="mt-0.5 flex items-baseline gap-1 text-base font-bold xl:text-lg">
                      <span
                        className={cell.isToday ? 'font-extrabold text-accent-strong' : 'text-ink'}
                      >
                        {cell.day}
                      </span>
                      <span className="text-[11px] font-normal text-muted">
                        {MONTH_NAMES[cell.month].slice(0, 3)}
                      </span>
                    </p>
                  </div>

                  {studied > 0 && (
                    <p className="mb-2 rounded-lg bg-accent-soft/50 px-2 py-1 text-[11px] font-medium text-accent-strong">
                      ⏱ {formatMinutes(studied)} de estudio
                    </p>
                  )}

                  {dayRems.length > 0 && (
                    <div className="mb-2 space-y-1.5">
                      {dayRems.map((r) => {
                        const exam = isExamReminder(r)
                        const sub = r.subjectId ? subjectById.get(r.subjectId) : undefined
                        return (
                          <div
                            key={r.id}
                            draggable
                            onDragStart={(e) =>
                              e.dataTransfer.setData('text/study-reminder-id', r.id)
                            }
                            onClick={(e) => {
                              e.stopPropagation()
                              setSelectedIso(cell.iso)
                              setDetailIso(cell.iso)
                            }}
                            style={sub ? { borderLeft: `3px solid ${sub.color}` } : undefined}
                            className={`flex cursor-pointer items-center gap-1.5 rounded-lg p-1.5 text-xs ${
                              exam
                                ? 'border border-accent/50 bg-accent-soft font-semibold'
                                : 'bg-surface-strong'
                            } ${r.done ? 'opacity-55 line-through' : ''}`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                updateReminder(r.id, { done: !r.done })
                              }}
                              aria-label={`${r.done ? 'Marcar pendiente' : 'Marcar completado'}: ${r.title}`}
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                r.done ? 'border-accent bg-accent text-bg' : 'border-muted'
                              }`}
                            >
                              {r.done && <Check size={10} />}
                            </button>
                            {exam && (
                              <GraduationCap size={13} className="shrink-0 text-accent-strong" />
                            )}
                            {!exam && sub && (
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: sub.color }}
                              />
                            )}
                            <span
                              className="min-w-0 flex-1 truncate"
                              title={sub ? `${r.title} (${sub.name})` : r.title}
                            >
                              {r.time ? `${r.time} · ` : ''}
                              {r.title}
                            </span>
                            {r.grade !== null && r.grade !== undefined && (
                              <span className="shrink-0 rounded bg-accent px-1 text-[9px] font-bold text-bg">
                                {r.grade}
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* Tareas rápidas del día */}
                  {tasks.length > 0 && (
                    <div className="mb-2 space-y-1">
                      {tasks.map((t) => (
                        <div
                          key={t.id}
                          className="group/task flex items-center justify-between gap-1 text-xs"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              toggleQuickTask(cell.iso, t.id)
                            }}
                            aria-pressed={t.done}
                            className={`flex min-w-0 flex-1 items-center gap-1.5 text-left ${
                              t.done ? 'text-muted line-through' : 'text-ink'
                            }`}
                          >
                            <span
                              className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                                t.done ? 'border-accent bg-accent text-bg' : 'border-line'
                              }`}
                            >
                              {t.done && <Check size={9} />}
                            </span>
                            <span className="truncate">{t.text}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              deleteQuickTask(cell.iso, t.id)
                            }}
                            title="Eliminar tarea rápida"
                            aria-label={`Eliminar tarea: ${t.text}`}
                            className="shrink-0 text-muted opacity-0 transition group-hover/task:opacity-100 hover:text-red-400 focus-visible:opacity-100"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Nota rápida / espacio de texto del día */}
                  <DayNoteTextarea
                    iso={cell.iso}
                    value={text}
                    onFocusDay={setSelectedIso}
                    onCommit={commitDayNote}
                    placeholder="Nota rápida, horarios, temas a estudiar…"
                    ariaLabel={`Notas de agenda para el ${formatFullDate(cell.iso)}`}
                    className="w-full flex-1 resize-none rounded-xl border border-line/50 bg-surface-strong/50 p-2.5 text-xs leading-relaxed text-ink placeholder:text-muted/50 outline-none focus:border-accent focus:bg-surface-strong"
                  />

                  {/* Añadir tarea rápida en 1 clic */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      addQuickTask(cell.iso)
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="mt-1.5 flex items-center gap-1"
                  >
                    <input
                      value={quickTaskDrafts[cell.iso] ?? ''}
                      onFocus={() => setSelectedIso(cell.iso)}
                      onChange={(e) =>
                        setQuickTaskDrafts((prev) => ({ ...prev, [cell.iso]: e.target.value }))
                      }
                      placeholder="+ Añadir tarea rápida…"
                      aria-label={`Añadir tarea rápida el ${formatFullDate(cell.iso)}`}
                      className="min-w-0 flex-1 rounded-lg border border-line/60 bg-bg/25 px-2 py-1 text-[11px] text-ink outline-none focus:border-accent"
                    />
                  </form>

                  {unlinkedExam && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        promoteLineToExam(cell.iso, unlinkedExam)
                      }}
                      className="mt-2 flex items-center justify-center gap-1 rounded-lg bg-accent-soft px-2 py-1 text-[11px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
                    >
                      <Sparkles size={11} /> Vincular «{unlinkedExam}»
                    </button>
                  )}
                </div>
              )
            })}
          </section>
        </div>
      )}

      {/* ── VISTA LISTA DEL MES (Agenda tipo cuaderno día por día, 100% consistente) ── */}
      {viewMode === 'list' && (
        <section className="glass space-y-2 p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-muted">
              Todos los días de {MONTH_NAMES[month]} {year}
            </h2>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted hover:text-ink">
              <input
                type="checkbox"
                checked={onlyActiveInList}
                onChange={(e) => setOnlyActiveInList(e.target.checked)}
                className="accent-(--accent)"
              />
              Mostrar solo días con notas, tareas o exámenes
            </label>
          </div>

          <div className="space-y-2.5">
            {onlyMonthCells
              .filter((cell) => {
                if (!matchesSearch(cell.iso)) return false
                if (!onlyActiveInList) return true
                const hasRem = (remindersByDate.get(cell.iso)?.length ?? 0) > 0
                const entry = agenda[cell.iso]
                const hasNotes = !!entry?.text?.trim() || (entry?.tasks?.length ?? 0) > 0
                return hasRem || hasNotes || cell.isToday
              })
              .map((cell) => {
                const dayRems = remindersByDate.get(cell.iso) ?? []
                const entry = agenda[cell.iso]
                const text = entry?.text ?? ''
                const tasks = entry?.tasks ?? []
                const studied = minutesByDate.get(cell.iso) ?? 0
                const unlinkedExam = detectUnlinkedExamLine(text, dayRems)
                const isDragTarget = dragOverIso === cell.iso

                return (
                  <div
                    key={cell.iso}
                    ref={cell.isToday ? todayListRef : undefined}
                    onClick={() => setSelectedIso(cell.iso)}
                    onDragOver={(e) => {
                      e.preventDefault()
                      if (dragOverIso !== cell.iso) setDragOverIso(cell.iso)
                    }}
                    onDragLeave={() => {
                      if (dragOverIso === cell.iso) setDragOverIso(null)
                    }}
                    onDrop={(e) => handleDropReminder(e, cell.iso)}
                    className={`flex flex-col gap-3 rounded-xl border p-3 transition sm:flex-row sm:items-start ${
                      isDragTarget
                        ? 'border-accent ring-2 ring-accent bg-accent-soft/35'
                        : cell.isToday
                          ? 'border-accent ring-2 ring-accent/60 bg-accent-soft/30 shadow-sm'
                          : selectedIso === cell.iso
                            ? 'border-accent/80 bg-surface-strong/80'
                            : 'border-line/70 bg-surface-strong/60 hover:border-accent/50'
                    }`}
                  >
                    {/* Columna de fecha y acciones */}
                    <div className="flex shrink-0 items-center justify-between gap-2 sm:w-40 sm:flex-col sm:items-start">
                      <div className="flex items-baseline gap-2">
                        <span
                          className={`flex h-8 w-8 items-center justify-center rounded-xl text-sm font-bold ${
                            cell.isToday
                              ? 'bg-accent text-bg shadow-xs ring-2 ring-accent/30'
                              : cell.isWeekend
                                ? 'bg-accent-soft/60 text-accent-strong'
                                : 'bg-surface text-ink'
                          }`}
                        >
                          {cell.day}
                        </span>
                        <div>
                          <p className="text-xs font-semibold text-ink">
                            {WEEKDAY_SHORT[cell.weekdayIdx]}
                          </p>
                          {cell.isToday && (
                            <span className="rounded-full bg-accent px-1.5 py-0.2 text-[9px] font-bold text-bg uppercase shadow-2xs">
                              Hoy
                            </span>
                          )}
                        </div>
                      </div>
                      {studied > 0 && (
                        <span className="text-[11px] font-medium text-accent-strong">
                          ⏱ {formatMinutes(studied)}
                        </span>
                      )}
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedIso(cell.iso)
                            setQuickExamOpenFor(cell.iso)
                          }}
                          title="Añadir examen o recordatorio"
                          className="flex items-center gap-1 rounded-lg bg-accent-soft px-2 py-1 text-[11px] font-medium text-accent-strong transition hover:bg-accent hover:text-bg"
                        >
                          <GraduationCap size={12} /> + Examen
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedIso(cell.iso)
                            setViewMode('week')
                          }}
                          title="Ver esta semana en vista semanal"
                          className="rounded-lg bg-surface px-1.5 py-1 text-[10px] font-medium text-muted hover:text-ink"
                        >
                          Semana
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedIso(cell.iso)
                            setDetailIso(cell.iso)
                          }}
                          title="Abrir detalle del día"
                          aria-label={`Abrir detalle del ${formatFullDate(cell.iso)}`}
                          className="rounded-lg bg-surface p-1 text-muted hover:text-ink"
                        >
                          <Expand size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Contenido del día: exámenes + tareas rápidas + nota rápida */}
                    <div className="min-w-0 flex-1 space-y-2.5">
                      {dayRems.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {dayRems.map((r) => {
                            const exam = isExamReminder(r)
                            const sub = r.subjectId ? subjectById.get(r.subjectId) : undefined
                            return (
                              <div
                                key={r.id}
                                draggable
                                onDragStart={(e) => {
                                  e.dataTransfer.setData('text/study-reminder-id', r.id)
                                  e.dataTransfer.effectAllowed = 'move'
                                }}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setSelectedIso(cell.iso)
                                  setDetailIso(cell.iso)
                                }}
                                className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                                  exam
                                    ? 'border-accent bg-accent-soft font-semibold text-ink'
                                    : 'border-line bg-surface text-ink'
                                } ${r.done ? 'opacity-55 line-through' : ''}`}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    updateReminder(r.id, { done: !r.done })
                                  }}
                                  aria-label={`${r.done ? 'Marcar pendiente' : 'Marcar completado'}: ${r.title}`}
                                  aria-pressed={r.done}
                                  className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                                    r.done ? 'border-accent bg-accent text-bg' : 'border-muted'
                                  }`}
                                >
                                  {r.done && <Check size={10} />}
                                </button>
                                {exam && <GraduationCap size={13} className="text-accent-strong" />}
                                <span>
                                  {r.time ? `${r.time} · ` : ''}
                                  {r.title}
                                </span>
                                {sub && (
                                  <span
                                    className="rounded-full px-1.5 py-0.2 text-[10px] font-semibold text-gray-900"
                                    style={{ backgroundColor: sub.color }}
                                  >
                                    {sub.name}
                                  </span>
                                )}
                                {r.grade !== null && r.grade !== undefined && (
                                  <span className="rounded bg-accent px-1.5 py-0.2 text-[10px] font-bold text-bg">
                                    Nota: {r.grade}
                                  </span>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}

                      {/* Nota rápida / Plan del día siempre visible en la vista de listado */}
                      <DayNoteTextarea
                        iso={cell.iso}
                        value={text}
                        onFocusDay={setSelectedIso}
                        onCommit={commitDayNote}
                        placeholder="Nota rápida del día: escribe tu plan, apuntes o entregas…"
                        ariaLabel={`Notas de agenda para el ${formatFullDate(cell.iso)}`}
                        rows={2}
                        className="w-full resize-y rounded-xl border border-line/60 bg-bg/30 px-3 py-2 text-xs leading-relaxed text-ink placeholder:text-muted/50 outline-none focus:border-accent focus:bg-surface-strong"
                      />

                      {/* Objetivos / Tareas rápidas del día en la vista de listado */}
                      <div className="space-y-1.5">
                        {tasks.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {tasks.map((t) => (
                              <div
                                key={t.id}
                                className="group/task inline-flex items-center gap-1.5 rounded-lg border border-line/70 bg-surface px-2.5 py-1 text-xs"
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    toggleQuickTask(cell.iso, t.id)
                                  }}
                                  aria-pressed={t.done}
                                  className={`flex items-center gap-1.5 text-left ${
                                    t.done ? 'text-muted line-through' : 'text-ink'
                                  }`}
                                >
                                  <span
                                    className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                                      t.done ? 'border-accent bg-accent text-bg' : 'border-line'
                                    }`}
                                  >
                                    {t.done && <Check size={9} />}
                                  </span>
                                  <span>{t.text}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    deleteQuickTask(cell.iso, t.id)
                                  }}
                                  title="Eliminar tarea rápida"
                                  aria-label={`Eliminar tarea: ${t.text}`}
                                  className="text-muted opacity-60 transition hover:text-red-400 group-hover/task:opacity-100 focus-visible:opacity-100"
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        <form
                          onSubmit={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            addQuickTask(cell.iso)
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-2"
                        >
                          <input
                            value={quickTaskDrafts[cell.iso] ?? ''}
                            onFocus={() => setSelectedIso(cell.iso)}
                            onChange={(e) =>
                              setQuickTaskDrafts((prev) => ({
                                ...prev,
                                [cell.iso]: e.target.value
                              }))
                            }
                            placeholder="+ Añadir tarea o nota rápida en lista (pulsa Intro)…"
                            aria-label={`Añadir tarea rápida el ${formatFullDate(cell.iso)}`}
                            className="min-w-0 flex-1 rounded-lg border border-line/60 bg-bg/20 px-2.5 py-1 text-xs text-ink outline-none focus:border-accent focus:bg-surface-strong"
                          />
                          {(quickTaskDrafts[cell.iso] ?? '').trim() && (
                            <button
                              type="submit"
                              className="rounded-lg bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent-strong hover:bg-accent hover:text-bg"
                            >
                              Añadir
                            </button>
                          )}
                        </form>
                      </div>

                      {unlinkedExam && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            promoteLineToExam(cell.iso, unlinkedExam)
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
                        >
                          <Sparkles size={11} /> Vincular «{unlinkedExam}» a Exámenes y
                          Recordatorios
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
          </div>
        </section>
      )}

      {/* ── MODAL RÁPIDO: Añadir Examen / Recordatorio sincronizado ────────── */}
      <AnimatePresence>
        {quickExamOpenFor && (
          <QuickExamModal
            initialIso={quickExamOpenFor}
            defaultSubjectId={subjectFilter !== 'all' ? subjectFilter : ''}
            onClose={() => setQuickExamOpenFor(null)}
            onSave={(draft) => {
              addReminder(draft)
              if (draft.date) jumpToDate(draft.date)
              setQuickExamOpenFor(null)
            }}
          />
        )}
      </AnimatePresence>

      {/* ── MODAL DETALLE DEL DÍA: Plan completo, checklist y gestión de exámenes ── */}
      <AnimatePresence>
        {detailIso && (
          <DayDetailModal
            iso={detailIso}
            onClose={() => setDetailIso(null)}
            onNavigateDay={(nextIso) => {
              jumpToDate(nextIso, true)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

/* ============================================================================
 * Modal rápido para añadir un Examen o Recordatorio (vinculado a Recordatorios)
 * ============================================================================ */
function QuickExamModal({
  initialIso,
  defaultSubjectId,
  onClose,
  onSave
}: {
  initialIso: string
  defaultSubjectId: string
  onClose: () => void
  onSave: (r: Omit<Reminder, 'id' | 'done'>) => void
}): React.JSX.Element {
  const { subjects } = useData()
  const [kind, setKind] = useState<'exam' | 'reminder'>('exam')
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(initialIso)
  const [time, setTime] = useState('')
  const [subjectId, setSubjectId] = useState(defaultSubjectId)
  const dialogRef = useRef<HTMLFormElement>(null)
  const fieldId = useId()

  useDialogA11y(true, onClose, dialogRef)

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!title.trim() || !date) return
    onSave({
      title: title.trim(),
      date,
      time: time || null,
      isExam: kind === 'exam',
      subjectId: subjectId || null
    })
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <motion.form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${fieldId}-title`}
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        className="glass w-full max-w-md space-y-4 bg-surface-strong p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3
            id={`${fieldId}-title`}
            className="flex items-center gap-2 text-base font-bold text-ink"
          >
            {kind === 'exam' ? (
              <GraduationCap size={18} className="text-accent-strong" />
            ) : (
              <Bell size={18} className="text-accent-strong" />
            )}
            <span>{kind === 'exam' ? 'Nuevo examen en la Agenda' : 'Nuevo recordatorio'}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1 text-muted hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        {/* Selector Examen vs Entrega/Recordatorio */}
        <div
          role="group"
          aria-label="Tipo de elemento"
          className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-bg/40 p-1"
        >
          <button
            type="button"
            aria-pressed={kind === 'exam'}
            onClick={() => setKind('exam')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
              kind === 'exam' ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
            }`}
          >
            <GraduationCap size={14} /> Examen
          </button>
          <button
            type="button"
            aria-pressed={kind === 'reminder'}
            onClick={() => setKind('reminder')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
              kind === 'reminder' ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
            }`}
          >
            <Bell size={14} /> Entrega / Tarea
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor={`${fieldId}-name`}
              className="mb-1 block text-xs font-medium text-muted"
            >
              Título
            </label>
            <input
              id={`${fieldId}-name`}
              data-autofocus
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === 'exam'
                  ? 'Ej. Parcial de Anatomía T1–T5'
                  : 'Ej. Entregar memoria de prácticas'
              }
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={`${fieldId}-date`}
                className="mb-1 block text-xs font-medium text-muted"
              >
                Fecha
              </label>
              <input
                id={`${fieldId}-date`}
                type="date"
                value={date}
                required
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
              />
            </div>
            <div>
              <label
                htmlFor={`${fieldId}-time`}
                className="mb-1 block text-xs font-medium text-muted"
              >
                Hora (opcional)
              </label>
              <input
                id={`${fieldId}-time`}
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={`${fieldId}-subj`}
              className="mb-1 block text-xs font-medium text-muted"
            >
              Asignatura
            </label>
            <select
              id={`${fieldId}-subj`}
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
            >
              <option value="">Sin asignatura específica</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="rounded-xl bg-accent-soft/50 px-3 py-2 text-[11px] text-muted">
          ✨ Se vinculará automáticamente con el panel de <strong>Recordatorios</strong> y con el
          aviso de <strong>Inicio</strong>.
        </p>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-surface px-4 py-2 text-xs font-medium text-muted hover:text-ink"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!title.trim() || !date}
            className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-bg transition hover:opacity-90 disabled:opacity-45"
          >
            Guardar
          </button>
        </div>
      </motion.form>
    </motion.div>
  )
}

/* ============================================================================
 * Modal de Detalle del Día: edición cómoda de texto, tareas y exámenes
 * ============================================================================ */
function DayDetailModal({
  iso,
  onClose,
  onNavigateDay
}: {
  iso: string
  onClose: () => void
  onNavigateDay: (nextIso: string) => void
}): React.JSX.Element {
  const {
    subjects,
    reminders,
    sessions,
    agenda,
    addReminder,
    updateReminder,
    deleteReminder,
    updateAgendaDay
  } = useData()

  const [newTaskText, setNewTaskText] = useState('')
  const [newRemTitle, setNewRemTitle] = useState('')
  const [newRemTime, setNewRemTime] = useState('')
  const [newRemSubject, setNewRemSubject] = useState('')
  const [newRemIsExam, setNewRemIsExam] = useState(true)
  const [editingRemId, setEditingRemId] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const titleId = useId()

  useDialogA11y(true, onClose, dialogRef)

  const entry = agenda[iso] ?? { text: '', tasks: [] }
  const tasks = entry.tasks ?? []
  const dayRems = reminders
    .filter((r) => r.date === iso)
    .sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1
      const aEx = isExamReminder(a)
      const bEx = isExamReminder(b)
      if (aEx !== bEx) return aEx ? -1 : 1
      return (a.time ?? '99:99').localeCompare(b.time ?? '99:99')
    })

  const studiedMin = sessions.filter((s) => s.date === iso).reduce((acc, s) => acc + s.minutes, 0)

  const stepDay = (delta: number): void => {
    const { year, month, day } = parseIso(iso)
    const dt = new Date(year, month, day + delta)
    onNavigateDay(makeIso(dt.getFullYear(), dt.getMonth(), dt.getDate()))
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      const typing =
        !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === 'ArrowLeft') stepDay(-1)
        else if (e.key === 'ArrowRight') stepDay(1)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso, onClose])

  const fullLabel = new Date(iso + 'T00:00:00').toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })

  const addTask = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!newTaskText.trim()) return
    const item: AgendaTask = {
      id: crypto.randomUUID(),
      text: newTaskText.trim(),
      done: false
    }
    updateAgendaDay(iso, (prev) => ({ tasks: [...(prev.tasks ?? []), item] }))
    setNewTaskText('')
  }

  const addDayReminder = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!newRemTitle.trim()) return
    addReminder({
      title: newRemTitle.trim(),
      date: iso,
      time: newRemTime || null,
      isExam: newRemIsExam,
      subjectId: newRemSubject || null
    })
    setNewRemTitle('')
    setNewRemTime('')
  }

  const dLeft = daysLeft(iso)

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-6"
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 16, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="glass flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden bg-surface-strong shadow-2xl"
      >
        {/* Cabecera del día con navegación día anterior / siguiente */}
        <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stepDay(-1)}
              aria-label="Día anterior"
              title="Día anterior (←)"
              className="rounded-lg border border-line p-1.5 text-muted hover:text-ink"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => stepDay(1)}
              aria-label="Día siguiente"
              title="Día siguiente (→)"
              className="rounded-lg border border-line p-1.5 text-muted hover:text-ink"
            >
              <ChevronRight size={16} />
            </button>
            <div className="ml-1">
              <h2 id={titleId} className="text-base font-bold text-ink capitalize sm:text-lg">
                {fullLabel}
              </h2>
              <p className="flex items-center gap-2 text-xs text-muted">
                {dLeft !== null && <span>{daysLabel(dLeft)}</span>}
                {studiedMin > 0 && <span>· ⏱ {formatMinutes(studiedMin)} estudiadas</span>}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle"
            className="rounded-xl p-1.5 text-muted hover:bg-accent-soft hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>

        {/* Cuerpo desplazable */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {/* 1. Exámenes y Recordatorios vinculados */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-accent-strong uppercase">
                <GraduationCap size={14} /> Exámenes y Recordatorios (vinculados)
              </h3>
              <span className="text-[11px] text-muted">{dayRems.length} en este día</span>
            </div>

            {dayRems.length > 0 && (
              <ul className="space-y-2">
                {dayRems.map((r) => {
                  const exam = isExamReminder(r)
                  const sub = subjects.find((s) => s.id === r.subjectId)
                  const isEditing = editingRemId === r.id

                  if (isEditing) {
                    return (
                      <ReminderInlineEditor
                        key={r.id}
                        reminder={r}
                        onClose={() => setEditingRemId(null)}
                      />
                    )
                  }

                  return (
                    <li
                      key={r.id}
                      className={`flex flex-wrap items-center gap-2.5 rounded-xl border p-2.5 text-xs ${
                        exam ? 'border-accent/60 bg-accent-soft/60' : 'border-line bg-surface'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => updateReminder(r.id, { done: !r.done })}
                        aria-label={`${r.done ? 'Marcar pendiente' : 'Marcar completado'}: ${r.title}`}
                        aria-pressed={r.done}
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          r.done
                            ? 'border-accent bg-accent text-bg'
                            : 'border-muted hover:border-accent'
                        }`}
                      >
                        {r.done && <Check size={12} />}
                      </button>

                      {exam ? (
                        <GraduationCap size={15} className="shrink-0 text-accent-strong" />
                      ) : (
                        <Bell size={14} className="shrink-0 text-muted" />
                      )}

                      <div className="min-w-0 flex-1">
                        <p
                          className={`font-semibold text-ink ${r.done ? 'line-through opacity-60' : ''}`}
                        >
                          {r.time ? `${r.time} · ` : ''}
                          {r.title}
                        </p>
                        {sub && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ background: sub.color }}
                            />
                            {sub.name}
                          </span>
                        )}
                      </div>

                      {/* Calificación rápida si es examen */}
                      {exam && (
                        <label className="flex items-center gap-1 text-[11px] text-muted">
                          <span>Nota:</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="10"
                            placeholder="—"
                            value={r.grade ?? ''}
                            onChange={(e) => {
                              const val = e.target.value
                              updateReminder(r.id, {
                                grade: val === '' ? null : Number(val)
                              })
                            }}
                            className="w-12 rounded-lg border border-line bg-surface-strong px-1.5 py-0.5 text-center text-xs font-semibold text-ink outline-none focus:border-accent"
                          />
                        </label>
                      )}

                      <button
                        type="button"
                        onClick={() => setEditingRemId(r.id)}
                        title="Editar"
                        aria-label={`Editar ${r.title}`}
                        className="rounded-lg p-1 text-muted hover:text-ink"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteReminder(r.id)}
                        title="Eliminar (también se borra de Recordatorios)"
                        aria-label={`Eliminar ${r.title}`}
                        className="rounded-lg p-1 text-muted hover:text-red-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}

            {/* Añadir examen o recordatorio directo en este día */}
            <form
              onSubmit={addDayReminder}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line bg-bg/25 p-2.5"
            >
              <button
                type="button"
                aria-pressed={newRemIsExam}
                onClick={() => setNewRemIsExam((v) => !v)}
                title="Alternar entre Examen o Recordatorio normal"
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  newRemIsExam ? 'bg-accent text-bg' : 'bg-surface text-muted hover:text-ink'
                }`}
              >
                {newRemIsExam ? <GraduationCap size={13} /> : <Bell size={13} />}
                <span>{newRemIsExam ? 'Examen' : 'Recordatorio'}</span>
              </button>
              <input
                value={newRemTitle}
                onChange={(e) => setNewRemTitle(e.target.value)}
                placeholder={
                  newRemIsExam ? 'Añadir examen este día…' : 'Añadir entrega o recordatorio…'
                }
                aria-label={newRemIsExam ? 'Título del examen' : 'Título del recordatorio'}
                className="min-w-40 flex-1 rounded-lg border border-line bg-surface-strong px-2.5 py-1.5 text-xs outline-none focus:border-accent"
              />
              <input
                type="time"
                value={newRemTime}
                onChange={(e) => setNewRemTime(e.target.value)}
                title="Hora opcional"
                aria-label="Hora opcional"
                className="w-22 rounded-lg border border-line bg-surface-strong px-2 py-1.5 text-xs outline-none focus:border-accent"
              />
              <select
                value={newRemSubject}
                onChange={(e) => setNewRemSubject(e.target.value)}
                aria-label="Asignatura"
                className="max-w-36 rounded-lg border border-line bg-surface-strong px-2 py-1.5 text-xs outline-none focus:border-accent"
              >
                <option value="">Asignatura…</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={!newRemTitle.trim()}
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-bg transition hover:opacity-90 disabled:opacity-40"
              >
                Añadir
              </button>
            </form>
          </div>

          {/* 2. Espacio de texto amplio del día */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
              <CalendarIcon size={13} /> Planificación y notas del día
            </label>
            <textarea
              value={entry.text}
              onChange={(e) => updateAgendaDay(iso, { text: e.target.value })}
              placeholder="Escribe aquí tu planificación del día: bloques de estudio, clases, páginas a resumir, dudas…"
              rows={5}
              className="w-full resize-y rounded-xl border border-line bg-bg/30 p-3 text-sm leading-relaxed text-ink outline-none focus:border-accent focus:bg-surface"
            />
          </div>

          {/* 3. Checklist rápida de tareas del día */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold tracking-wide text-muted uppercase">
              Objetivos rápidos del día
            </h3>
            {tasks.length > 0 && (
              <ul className="space-y-1.5">
                {tasks.map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center gap-2 rounded-lg bg-bg/25 px-2.5 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        updateAgendaDay(iso, (prev) => ({
                          tasks: (prev.tasks ?? []).map((x) =>
                            x.id === t.id ? { ...x, done: !x.done } : x
                          )
                        }))
                      }
                      aria-label={`${t.done ? 'Marcar pendiente' : 'Marcar completado'}: ${t.text}`}
                      aria-pressed={t.done}
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        t.done ? 'border-accent bg-accent text-bg' : 'border-line'
                      }`}
                    >
                      {t.done && <Check size={10} />}
                    </button>
                    <span className={`flex-1 ${t.done ? 'text-muted line-through' : 'text-ink'}`}>
                      {t.text}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateAgendaDay(iso, (prev) => ({
                          tasks: (prev.tasks ?? []).filter((x) => x.id !== t.id)
                        }))
                      }
                      aria-label={`Eliminar objetivo: ${t.text}`}
                      className="text-muted hover:text-red-400"
                    >
                      <X size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={addTask} className="flex gap-2">
              <input
                value={newTaskText}
                onChange={(e) => setNewTaskText(e.target.value)}
                placeholder="Nuevo objetivo para este día (pulsa Intro)…"
                aria-label="Nuevo objetivo para este día"
                className="flex-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs outline-none focus:border-accent"
              />
              <button
                type="submit"
                disabled={!newTaskText.trim()}
                className="flex items-center gap-1 rounded-xl bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-strong transition hover:bg-accent hover:text-bg disabled:opacity-40"
              >
                <Plus size={14} /> Añadir
              </button>
            </form>
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

function ReminderInlineEditor({
  reminder,
  onClose
}: {
  reminder: Reminder
  onClose: () => void
}): React.JSX.Element {
  const { subjects, updateReminder } = useData()
  const [title, setTitle] = useState(reminder.title)
  const [date, setDate] = useState(reminder.date ?? '')
  const [time, setTime] = useState(reminder.time ?? '')
  const [subjectId, setSubjectId] = useState(reminder.subjectId ?? '')
  const [isExam, setIsExam] = useState(isExamReminder(reminder))

  const save = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!title.trim() || !date) return
    updateReminder(reminder.id, {
      title: title.trim(),
      date,
      time: time || null,
      isExam,
      subjectId: subjectId || null
    })
    onClose()
  }

  return (
    <form
      onSubmit={save}
      className="space-y-2 rounded-xl border border-accent bg-surface p-3 text-xs"
    >
      <div className="flex flex-wrap gap-2">
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="min-w-40 flex-1 rounded-lg border border-line bg-surface-strong px-2.5 py-1.5 outline-none focus:border-accent"
        />
        <button
          type="button"
          onClick={() => setIsExam((v) => !v)}
          className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold ${
            isExam ? 'bg-accent text-bg' : 'bg-accent-soft text-muted'
          }`}
        >
          <GraduationCap size={13} /> Examen
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-lg border border-line bg-surface-strong px-2 py-1 outline-none focus:border-accent"
        />
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="rounded-lg border border-line bg-surface-strong px-2 py-1 outline-none focus:border-accent"
        />
        <select
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          className="flex-1 rounded-lg border border-line bg-surface-strong px-2 py-1 outline-none focus:border-accent"
        >
          <option value="">Sin asignatura</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-surface-strong px-2.5 py-1 text-muted hover:text-ink"
        >
          Cancelar
        </button>
        <button type="submit" className="rounded-lg bg-accent px-3 py-1 font-semibold text-bg">
          Guardar
        </button>
      </div>
    </form>
  )
}
