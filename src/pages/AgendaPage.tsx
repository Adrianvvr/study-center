import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import type { AgendaTask, Reminder } from '../shared/types'
import {
  useAgenda,
  useDataActions,
  useReminders,
  useSessions,
  useSubjects
} from '../context/DataContext'
import { daysLeft } from '../lib/dates'
import { isExamReminder } from '../lib/exams'
import { useTodayIso } from '../hooks/useTodayIso'
import AgendaHeader from '../components/agenda/AgendaHeader'
import MonthView from '../components/agenda/MonthView'
import {
  DayInspectorDrawer,
  DayInspectorSidebar
} from '../components/agenda/DayInspectorPanel'
import WeekView from '../components/agenda/WeekView'
import ListView from '../components/agenda/ListView'
import { DayDetailModal, QuickExamModal } from '../components/agenda/AgendaModals'
import {
  EMPTY_REMINDERS,
  EMPTY_TASKS,
  MONTH_NAMES,
  buildMonthGrid,
  buildWeekCells,
  makeIso,
  parseDropPayload,
  parseIso,
  sortDayReminders,
  type DayCell,
  type ViewMode
} from '../components/agenda/agendaUtils'

export default function AgendaPage(): React.JSX.Element {
  const subjects = useSubjects()
  const reminders = useReminders()
  const sessions = useSessions()
  const agenda = useAgenda()
  const { addReminder, updateReminder, deleteReminder, updateAgendaDay } = useDataActions()

  const todayIso = useTodayIso()
  const initialParsed = useMemo(() => parseIso(todayIso), [todayIso])

  const [year, setYear] = useState(initialParsed.year)
  const [month, setMonth] = useState(initialParsed.month) // 0-11
  const [selectedIso, setSelectedIso] = useState<string>(todayIso)
  const [viewMode, setViewMode] = useState<ViewMode>('month')
  const [subjectFilter, setSubjectFilter] = useState<string>('all')
  const [query, setQuery] = useState('')

  // Panel deslizable en pantallas estrechas (< lg) y modales
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [detailIso, setDetailIso] = useState<string | null>(null)
  const [quickExamOpenFor, setQuickExamOpenFor] = useState<string | null>(null)
  const [dragOverIso, setDragOverIso] = useState<string | null>(null)

  const agendaRef = useRef(agenda)
  const selectedIsoRef = useRef(selectedIso)
  useEffect(() => {
    agendaRef.current = agenda
    selectedIsoRef.current = selectedIso
  }, [agenda, selectedIso])

  const subjectById = useMemo(() => {
    const map = new Map<string, (typeof subjects)[number]>()
    for (const s of subjects) map.set(s.id, s)
    return map
  }, [subjects])

  const lowerQuery = query.trim().toLowerCase()

  // Agrupar recordatorios y exámenes por fecha 'YYYY-MM-DD'
  const remindersByDate = useMemo(() => {
    const map = new Map<string, Reminder[]>()
    for (const r of reminders) {
      if (!r.date) continue
      if (subjectFilter !== 'all' && r.subjectId !== subjectFilter) continue
      if (lowerQuery && !r.title.toLowerCase().includes(lowerQuery)) continue
      const list = map.get(r.date)
      if (list) list.push(r)
      else map.set(r.date, [r])
    }
    for (const list of map.values()) {
      sortDayReminders(list)
    }
    return map
  }, [reminders, subjectFilter, lowerQuery])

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

  const applyMonthYear = useCallback(
    (nextYear: number, nextMonth: number): void => {
      setYear(nextYear)
      setMonth(nextMonth)
      const cur = parseIso(selectedIsoRef.current)
      if (cur.year === nextYear && cur.month === nextMonth) return
      const todayP = parseIso(todayIso)
      if (todayP.year === nextYear && todayP.month === nextMonth) {
        setSelectedIso(todayIso)
      } else {
        const maxDay = new Date(nextYear, nextMonth + 1, 0).getDate()
        setSelectedIso(makeIso(nextYear, nextMonth, Math.min(cur.day, maxDay)))
      }
    },
    [todayIso]
  )

  const goPrevMonth = useCallback((): void => {
    if (month === 0) applyMonthYear(year - 1, 11)
    else applyMonthYear(year, month - 1)
  }, [year, month, applyMonthYear])

  const goNextMonth = useCallback((): void => {
    if (month === 11) applyMonthYear(year + 1, 0)
    else applyMonthYear(year, month + 1)
  }, [year, month, applyMonthYear])

  const stepWeek = useCallback((deltaWeeks: number): void => {
    const { year: y, month: m, day: d } = parseIso(selectedIsoRef.current)
    const target = new Date(y, m, d + deltaWeeks * 7)
    const iso = makeIso(target.getFullYear(), target.getMonth(), target.getDate())
    setSelectedIso(iso)
    setYear(target.getFullYear())
    setMonth(target.getMonth())
  }, [])

  const goToday = useCallback((): void => {
    const p = parseIso(todayIso)
    setYear(p.year)
    setMonth(p.month)
    setSelectedIso(todayIso)
  }, [todayIso])

  const jumpToDate = useCallback((iso: string, openDetail = false): void => {
    const p = parseIso(iso)
    setYear(p.year)
    setMonth(p.month)
    setSelectedIso(iso)
    if (openDetail) setDetailIso(iso)
  }, [])

  const selectMonthDay = useCallback((iso: string): void => {
    const p = parseIso(iso)
    setSelectedIso(iso)
    setYear(p.year)
    setMonth(p.month)
    if (window.innerWidth < 1024) {
      setDrawerOpen(true)
    }
  }, [])

  const stepInspectorDay = useCallback((nextIso: string): void => {
    const p = parseIso(nextIso)
    setSelectedIso(nextIso)
    setYear(p.year)
    setMonth(p.month)
  }, [])

  const handleJumpToExam = useCallback(
    (iso: string): void => {
      jumpToDate(iso)
      if (viewMode === 'month' && window.innerWidth < 1024) {
        setDrawerOpen(true)
      }
    },
    [jumpToDate, viewMode]
  )

  const handleOpenWeekForDay = useCallback((iso: string): void => {
    const p = parseIso(iso)
    setYear(p.year)
    setMonth(p.month)
    setSelectedIso(iso)
    setViewMode('week')
  }, [])

  const addQuickTask = useCallback(
    (iso: string, text: string): void => {
      const raw = text.trim()
      if (!raw) return
      const item: AgendaTask = {
        id: crypto.randomUUID(),
        text: raw,
        done: false
      }
      updateAgendaDay(iso, (prev) => ({ tasks: [...(prev.tasks ?? []), item] }))
    },
    [updateAgendaDay]
  )

  const toggleQuickTask = useCallback(
    (iso: string, taskId: string): void => {
      updateAgendaDay(iso, (prev) => ({
        tasks: (prev.tasks ?? []).map((x) => (x.id === taskId ? { ...x, done: !x.done } : x))
      }))
    },
    [updateAgendaDay]
  )

  const deleteQuickTask = useCallback(
    (iso: string, taskId: string): void => {
      updateAgendaDay(iso, (prev) => ({
        tasks: (prev.tasks ?? []).filter((x) => x.id !== taskId)
      }))
    },
    [updateAgendaDay]
  )

  const moveTask = useCallback(
    (fromIso: string, taskId: string, toIso: string): void => {
      if (fromIso === toIso) return
      const task = agendaRef.current[fromIso]?.tasks?.find((t) => t.id === taskId)
      if (!task) return
      updateAgendaDay(fromIso, (prev) => ({
        tasks: (prev.tasks ?? []).filter((t) => t.id !== taskId)
      }))
      updateAgendaDay(toIso, (prev) => {
        const cur = prev.tasks ?? []
        if (cur.some((t) => t.id === task.id)) return {}
        return { tasks: [...cur, task] }
      })
    },
    [updateAgendaDay]
  )

  const handleDropOnDay = useCallback(
    (e: React.DragEvent, targetIso: string): void => {
      e.preventDefault()
      setDragOverIso(null)
      const payload = parseDropPayload(e)
      if (!payload) return
      if (payload.kind === 'reminder') {
        updateReminder(payload.reminderId, { date: targetIso })
      } else if (payload.kind === 'task') {
        moveTask(payload.fromIso, payload.taskId, targetIso)
      }
    },
    [updateReminder, moveTask]
  )

  const handleDragOverDay = useCallback((iso: string): void => {
    setDragOverIso((prev) => (prev === iso ? prev : iso))
  }, [])

  const handleDragLeaveDay = useCallback((iso: string): void => {
    setDragOverIso((prev) => (prev === iso ? null : prev))
  }, [])

  const handleToggleReminder = useCallback(
    (id: string, done: boolean): void => {
      updateReminder(id, { done })
    },
    [updateReminder]
  )

  const promoteLineToExam = useCallback(
    (iso: string, lineTitle: string): void => {
      addReminder({
        title: lineTitle,
        date: iso,
        time: null,
        isExam: true,
        subjectId: subjectFilter !== 'all' ? subjectFilter : null
      })
    },
    [addReminder, subjectFilter]
  )

  const commitDayNote = useCallback(
    (iso: string, nextText: string): void => {
      updateAgendaDay(iso, { text: nextText })
    },
    [updateAgendaDay]
  )

  const openNewEvent = useCallback(() => {
    setQuickExamOpenFor(selectedIsoRef.current)
  }, [])

  const closeDrawer = useCallback(() => setDrawerOpen(false), [])

  const matchesSearch = useCallback(
    (iso: string): boolean => {
      if (!lowerQuery) return true
      const entry = agenda[iso]
      if (entry?.text?.toLowerCase().includes(lowerQuery)) return true
      if (entry?.tasks?.some((t) => t.text.toLowerCase().includes(lowerQuery))) return true
      if ((remindersByDate.get(iso)?.length ?? 0) > 0) return true
      return false
    },
    [lowerQuery, agenda, remindersByDate]
  )

  const selectedEntry = agenda[selectedIso]
  const inspectorProps = {
    iso: selectedIso,
    todayIso,
    dayRems: remindersByDate.get(selectedIso) ?? EMPTY_REMINDERS,
    text: selectedEntry?.text ?? '',
    tasks: selectedEntry?.tasks ?? EMPTY_TASKS,
    studied: minutesByDate.get(selectedIso) ?? 0,
    subjects,
    subjectById,
    defaultSubjectId: subjectFilter !== 'all' ? subjectFilter : '',
    onStepDay: stepInspectorDay,
    onExpand: setDetailIso,
    onAddReminder: addReminder,
    onUpdateReminder: updateReminder,
    onDeleteReminder: deleteReminder,
    onAddTask: addQuickTask,
    onToggleTask: toggleQuickTask,
    onDeleteTask: deleteQuickTask,
    onMoveTask: moveTask,
    onCommitNote: commitDayNote,
    onPromoteExam: promoteLineToExam
  }

  return (
    <div className="space-y-3 pb-8 sm:space-y-3.5 sm:pb-16">
      <AgendaHeader
        year={year}
        month={month}
        viewMode={viewMode}
        query={query}
        subjectFilter={subjectFilter}
        subjects={subjects}
        subjectById={subjectById}
        monthStats={monthStats}
        upcomingGlobalExams={upcomingGlobalExams}
        onPrevMonth={goPrevMonth}
        onNextMonth={goNextMonth}
        onApplyMonthYear={applyMonthYear}
        onGoToday={goToday}
        onChangeView={setViewMode}
        onChangeQuery={setQuery}
        onChangeSubjectFilter={setSubjectFilter}
        onOpenNewEvent={openNewEvent}
        onJumpToExam={handleJumpToExam}
      />

      {/* ── VISTA MENSUAL: Maestro-detalle limpio (calendario + panel lateral del día) ── */}
      {viewMode === 'month' && (
        <div className="flex items-start gap-3.5">
          <MonthView
            monthGrid={monthGrid}
            agenda={agenda}
            remindersByDate={remindersByDate}
            minutesByDate={minutesByDate}
            subjectById={subjectById}
            selectedIso={selectedIso}
            dragOverIso={dragOverIso}
            matchesSearch={matchesSearch}
            onSelectDay={selectMonthDay}
            onOpenDetail={setDetailIso}
            onOpenQuickExam={setQuickExamOpenFor}
            onDragOverDay={handleDragOverDay}
            onDragLeaveDay={handleDragLeaveDay}
            onDropDay={handleDropOnDay}
          />
          <DayInspectorSidebar {...inspectorProps} />
          <DayInspectorDrawer open={drawerOpen} onClose={closeDrawer} {...inspectorProps} />
        </div>
      )}

      {/* ── VISTA SEMANAL: Ancho completo, columnas respiratorias y notas bajo demanda ── */}
      {viewMode === 'week' && (
        <WeekView
          todayIso={todayIso}
          weekCells={weekCells}
          monthWeeks={monthWeeks}
          activeWeekIdx={activeWeekIdx}
          weekRangeLabel={weekRangeLabel}
          agenda={agenda}
          remindersByDate={remindersByDate}
          minutesByDate={minutesByDate}
          subjectById={subjectById}
          selectedIso={selectedIso}
          dragOverIso={dragOverIso}
          matchesSearch={matchesSearch}
          onStepWeek={stepWeek}
          onSelectDay={setSelectedIso}
          onOpenQuickExam={setQuickExamOpenFor}
          onOpenDetail={setDetailIso}
          onDragOverDay={handleDragOverDay}
          onDragLeaveDay={handleDragLeaveDay}
          onDropDay={handleDropOnDay}
          onToggleReminder={handleToggleReminder}
          onAddTask={addQuickTask}
          onToggleTask={toggleQuickTask}
          onDeleteTask={deleteQuickTask}
          onMoveTask={moveTask}
          onCommitNote={commitDayNote}
          onPromoteExam={promoteLineToExam}
        />
      )}

      {/* ── VISTA LISTA: Cuaderno compacto (actividad + hoy por defecto) ── */}
      {viewMode === 'list' && (
        <ListView
          year={year}
          month={month}
          todayIso={todayIso}
          onlyMonthCells={onlyMonthCells}
          agenda={agenda}
          remindersByDate={remindersByDate}
          minutesByDate={minutesByDate}
          subjectById={subjectById}
          selectedIso={selectedIso}
          dragOverIso={dragOverIso}
          matchesSearch={matchesSearch}
          onSelectDay={setSelectedIso}
          onOpenQuickExam={setQuickExamOpenFor}
          onOpenWeek={handleOpenWeekForDay}
          onOpenDetail={setDetailIso}
          onDragOverDay={handleDragOverDay}
          onDragLeaveDay={handleDragLeaveDay}
          onDropDay={handleDropOnDay}
          onToggleReminder={handleToggleReminder}
          onAddTask={addQuickTask}
          onToggleTask={toggleQuickTask}
          onDeleteTask={deleteQuickTask}
          onMoveTask={moveTask}
          onCommitNote={commitDayNote}
          onPromoteExam={promoteLineToExam}
        />
      )}

      {/* ── MODAL RÁPIDO: Añadir Examen / Entrega ── */}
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

      {/* ── MODAL AMPLIADO DEL DÍA (foco total) ── */}
      <AnimatePresence>
        {detailIso && (
          <DayDetailModal
            iso={detailIso}
            onClose={() => setDetailIso(null)}
            onNavigateDay={(nextIso) => jumpToDate(nextIso, true)}
            onMoveTask={moveTask}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
