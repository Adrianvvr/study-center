import { memo, useState } from 'react'
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  GraduationCap,
  LayoutGrid,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  X
} from 'lucide-react'
import type { Reminder } from '../../shared/types'
import type { FullSubject } from '../../lib/subjects'
import { daysLabel, daysLeft, formatMinutes } from '../../lib/dates'
import { MONTH_NAMES, type ViewMode } from './agendaUtils'

export interface AgendaMonthStats {
  examsCount: number
  pendingReminders: number
  plannedDays: number
  studiedMinutes: number
}

interface AgendaHeaderProps {
  year: number
  month: number
  viewMode: ViewMode
  query: string
  subjectFilter: string
  subjects: FullSubject[]
  subjectById: Map<string, FullSubject>
  monthStats: AgendaMonthStats
  upcomingGlobalExams: Reminder[]
  onPrevMonth: () => void
  onNextMonth: () => void
  onApplyMonthYear: (nextYear: number, nextMonth: number) => void
  onGoToday: () => void
  onChangeView: (mode: ViewMode) => void
  onChangeQuery: (q: string) => void
  onChangeSubjectFilter: (id: string) => void
  onOpenNewEvent: () => void
  onJumpToExam: (iso: string) => void
}

const AgendaHeader = memo(function AgendaHeader({
  year,
  month,
  viewMode,
  query,
  subjectFilter,
  subjects,
  subjectById,
  monthStats,
  upcomingGlobalExams,
  onPrevMonth,
  onNextMonth,
  onApplyMonthYear,
  onGoToday,
  onChangeView,
  onChangeQuery,
  onChangeSubjectFilter,
  onOpenNewEvent,
  onJumpToExam
}: AgendaHeaderProps): React.JSX.Element {
  const [yearDraft, setYearDraft] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const hasActiveFilter = query.trim().length > 0 || subjectFilter !== 'all'
  const showFilterBar = filtersOpen || hasActiveFilter

  const hasSubStrip =
    upcomingGlobalExams.length > 0 ||
    monthStats.examsCount > 0 ||
    monthStats.pendingReminders > 0 ||
    monthStats.studiedMinutes > 0

  return (
    <header className="glass flex flex-col gap-2 px-2.5 py-2 sm:gap-2.5 sm:px-4 sm:py-3">
      {/* Barra única principal: Mes/Año + Hoy | Mes/Semana/Lista | Filtrar + Nuevo */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Izquierda: selector de mes y año + botón Hoy */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="flex items-center rounded-xl border border-line/80 bg-surface-strong/85 p-0.5">
            <button
              type="button"
              onClick={onPrevMonth}
              title="Mes anterior"
              aria-label="Mes anterior"
              className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink sm:p-1.5"
            >
              <ChevronLeft size={16} />
            </button>
            <div className="flex items-center gap-1 px-1.5 sm:px-2">
              <select
                value={month}
                onChange={(e) => onApplyMonthYear(year, Number(e.target.value))}
                aria-label="Seleccionar mes"
                className="cursor-pointer bg-transparent text-sm font-bold text-ink outline-none sm:text-base"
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
                    onApplyMonthYear(y, month)
                  }
                }}
                onBlur={() => {
                  if (yearDraft !== null && yearDraft.trim() !== '') {
                    const y = Math.round(Number(yearDraft))
                    if (Number.isFinite(y)) {
                      onApplyMonthYear(Math.min(2100, Math.max(2000, y)), month)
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
                className="w-13 rounded-sm bg-transparent text-sm font-bold text-accent-strong outline-none focus:bg-accent-soft/50 sm:w-14 sm:text-base"
              />
            </div>
            <button
              type="button"
              onClick={onNextMonth}
              title="Mes siguiente"
              aria-label="Mes siguiente"
              className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-ink sm:p-1.5"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <button
            type="button"
            onClick={onGoToday}
            className="rounded-xl border border-line/80 bg-surface-strong/85 px-2.5 py-1.5 text-xs font-semibold text-ink transition hover:border-accent hover:text-accent-strong"
          >
            Hoy
          </button>
        </div>

        {/* Centro: conmutador segmentado Mes / Semana / Lista */}
        <div
          role="group"
          aria-label="Modo de vista de la agenda"
          className="flex flex-1 justify-center rounded-xl border border-line/80 bg-surface-strong/85 p-0.5 sm:flex-none"
        >
          <button
            type="button"
            onClick={() => onChangeView('month')}
            title="Vista mensual"
            aria-pressed={viewMode === 'month'}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition sm:flex-none ${
              viewMode === 'month' ? 'bg-accent text-bg shadow-2xs' : 'text-muted hover:text-ink'
            }`}
          >
            <LayoutGrid size={13} />
            <span>Mes</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView('week')}
            title="Vista semanal"
            aria-pressed={viewMode === 'week'}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition sm:flex-none ${
              viewMode === 'week' ? 'bg-accent text-bg shadow-2xs' : 'text-muted hover:text-ink'
            }`}
          >
            <Columns3 size={13} />
            <span>Semana</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView('list')}
            title="Vista de lista"
            aria-pressed={viewMode === 'list'}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition sm:flex-none ${
              viewMode === 'list' ? 'bg-accent text-bg shadow-2xs' : 'text-muted hover:text-ink'
            }`}
          >
            <List size={13} />
            <span>Lista</span>
          </button>
        </div>

        {/* Derecha: botón desplegable Buscar/Filtrar + botón principal + Nuevo */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            aria-expanded={showFilterBar}
            title="Buscar y filtrar por asignatura"
            className={`relative flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
              showFilterBar
                ? 'border-accent bg-accent-soft text-accent-strong'
                : 'border-line/80 bg-surface-strong/85 text-muted hover:border-accent/60 hover:text-ink'
            }`}
          >
            <SlidersHorizontal size={13} />
            <span className="hidden sm:inline">Filtrar</span>
            {hasActiveFilter && (
              <span
                className="h-1.5 w-1.5 rounded-full bg-accent"
                aria-label="Filtros activos"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenNewEvent}
            className="flex shrink-0 items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-bg shadow-xs transition hover:opacity-90"
          >
            <Plus size={14} />
            <span>Nuevo</span>
          </button>
        </div>
      </div>

      {/* Barra desplegable de búsqueda y filtro por asignatura */}
      {showFilterBar && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line/50 pt-2.5">
          <div className="relative min-w-44 flex-1 sm:max-w-xs">
            <Search
              size={13}
              className="pointer-events-none absolute top-2 left-2.5 text-muted"
            />
            <input
              value={query}
              onChange={(e) => onChangeQuery(e.target.value)}
              placeholder="Buscar exámenes, tareas o notas…"
              aria-label="Buscar en la agenda"
              className="w-full rounded-xl border border-line bg-surface-strong py-1.5 pr-7 pl-8 text-xs outline-none focus:border-accent"
            />
            {query && (
              <button
                type="button"
                onClick={() => onChangeQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute top-1.5 right-2 rounded p-0.5 text-muted hover:text-ink"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => onChangeSubjectFilter(e.target.value)}
            aria-label="Filtrar por asignatura"
            className="max-w-52 rounded-xl border border-line bg-surface-strong px-2.5 py-1.5 text-xs outline-none focus:border-accent"
          >
            <option value="all">Todas las asignaturas</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                onChangeQuery('')
                onChangeSubjectFilter('all')
              }}
              className="rounded-lg px-2 py-1 text-xs font-medium text-accent-strong transition hover:bg-accent-soft"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      )}

      {/* Franja inferior discreta: próximos exámenes + métricas esenciales del mes */}
      {hasSubStrip && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-line/45 pt-2 text-[11px]">
          {upcomingGlobalExams.length > 0 ? (
            <div className="no-scrollbar flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
              <span className="flex items-center gap-1 font-medium text-muted">
                <GraduationCap size={12} className="text-accent-strong" />
                Próximos:
              </span>
              {upcomingGlobalExams.map((ex) => {
                const sub = ex.subjectId ? subjectById.get(ex.subjectId) : undefined
                const d = daysLeft(ex.date) ?? 0
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => ex.date && onJumpToExam(ex.date)}
                    title={`Ir al ${ex.date}: ${ex.title}`}
                    className="flex items-center gap-1.5 rounded-full border border-line/70 bg-surface-strong/80 px-2.5 py-0.5 text-[11px] transition hover:border-accent"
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
          ) : (
            <span />
          )}

          <div className="flex flex-wrap items-center gap-2.5 text-muted">
            {monthStats.examsCount > 0 && (
              <span className="flex items-center gap-1">
                <GraduationCap size={12} className="text-accent-strong" />
                <strong className="text-ink">{monthStats.examsCount}</strong>{' '}
                {monthStats.examsCount === 1 ? 'examen' : 'exámenes'}
              </span>
            )}
            {monthStats.pendingReminders > 0 && (
              <span className="flex items-center gap-1">
                <Bell size={11} className="text-accent-strong" />
                <strong className="text-ink">{monthStats.pendingReminders}</strong>{' '}
                {monthStats.pendingReminders === 1 ? 'entrega' : 'entregas'}
              </span>
            )}
            {monthStats.studiedMinutes > 0 && (
              <span className="flex items-center gap-1">
                <Clock size={11} className="text-accent-strong" />
                <strong className="text-ink">{formatMinutes(monthStats.studiedMinutes)}</strong>
              </span>
            )}
          </div>
        </div>
      )}
    </header>
  )
})

export default AgendaHeader
