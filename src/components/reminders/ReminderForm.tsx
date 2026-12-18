import { useState } from 'react'
import { CalendarDays, Check, GraduationCap, Plus, X } from 'lucide-react'
import { useSubjects } from '../../context/DataContext'
import {
  addDays,
  daysLeft,
  formatFullDate,
  localDateStr,
  remainingDaysText,
  shortDate
} from '../../lib/dates'

export interface ReminderDraft {
  title: string
  date: string | null
  time?: string | null
  isExam: boolean
  subjectId: string | null
}

const PRESETS: { label: string; days: number }[] = [
  { label: 'Hoy', days: 0 },
  { label: 'Mañana', days: 1 },
  { label: '3 días', days: 3 },
  { label: '1 sem', days: 7 }
]

/**
 * Formulario compartido para crear y editar recordatorios.
 * Atajos de fecha ("dentro de 3 días"…), asignatura opcional y marca de examen.
 * Enter guarda, Esc cancela.
 */
export default function ReminderForm({
  initial,
  onSubmit,
  onCancel,
  editing = false,
  lockSubject = false,
  placeholder = 'Recuérdame…'
}: {
  initial: ReminderDraft
  onSubmit: (d: ReminderDraft) => void
  onCancel?: () => void
  editing?: boolean
  /** Oculta el selector de asignatura (p. ej. dentro de una asignatura) */
  lockSubject?: boolean
  placeholder?: string
}): React.JSX.Element {
  const subjects = useSubjects()
  const [title, setTitle] = useState(initial.title)
  const [date, setDate] = useState(initial.date ?? '')
  const [time, setTime] = useState(initial.time ?? '')
  const [isExam, setIsExam] = useState(initial.isExam)
  const [userToggledExam, setUserToggledExam] = useState(false)
  const [subjectId, setSubjectId] = useState(initial.subjectId ?? '')
  const [custom, setCustom] = useState(false)

  const looksLikeExam = /\b(examen|ex[aá]menes|parcial|convocatoria)\b/i.test(title)
  const effectiveIsExam = userToggledExam ? isExam : isExam || looksLikeExam

  const presetActive = (days: number): boolean => !custom && date === addDays(days)
  const isCustomDate = !!date && !PRESETS.some((p) => date === addDays(p.days))

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!title.trim()) return
    const finalDate = date || (effectiveIsExam ? localDateStr() : null)
    onSubmit({
      title: title.trim(),
      date: finalDate,
      time: finalDate && time ? time : null,
      isExam: effectiveIsExam && !!finalDate,
      subjectId: subjectId || null
    })
    if (!editing) {
      setTitle('')
      setDate('')
      setTime('')
      setIsExam(false)
      setUserToggledExam(false)
      setCustom(false)
      if (!lockSubject) setSubjectId('')
    }
  }

  const chip = (active: boolean): string =>
    `rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
      active ? 'bg-accent text-bg' : 'bg-accent-soft text-muted hover:text-ink'
    }`

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && onCancel) {
          e.stopPropagation()
          onCancel()
        }
      }}
      className="space-y-2"
    >
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={placeholder}
        autoFocus={editing}
        aria-label="Texto del recordatorio"
        className="w-full rounded-lg border border-line bg-surface-strong px-3 py-1.5 text-sm outline-none focus:border-accent"
      />

      <div className="flex flex-wrap items-center gap-1">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            aria-pressed={presetActive(p.days)}
            onClick={() => {
              setCustom(false)
              setDate(presetActive(p.days) ? '' : addDays(p.days))
            }}
            className={chip(presetActive(p.days))}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setCustom((c) => !c)}
          aria-expanded={custom}
          aria-label="Elegir fecha"
          title="Elegir fecha (día/mes/año)"
          className={`${chip(custom || isCustomDate)} flex items-center gap-1`}
        >
          <CalendarDays size={12} />
          <span>{custom ? 'Cerrar fecha' : isCustomDate ? shortDate(date) : 'Otra fecha'}</span>
        </button>
        {date && (
          <span className="ml-auto text-[11px] font-semibold text-accent-strong">
            {formatFullDate(date)} · {remainingDaysText(daysLeft(date))}
          </span>
        )}
      </div>

      {custom ? (
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={date}
            autoFocus
            onChange={(e) => {
              setDate(e.target.value)
              if (!e.target.value) setIsExam(false)
            }}
            aria-label="Fecha (día/mes/año)"
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface-strong px-2.5 py-1 text-xs outline-none focus:border-accent"
          />
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            aria-label="Hora opcional"
            title="Hora opcional"
            className="w-24 rounded-lg border border-line bg-surface-strong px-2 py-1 text-xs outline-none focus:border-accent"
          />
          {date && (
            <button
              type="button"
              onClick={() => {
                setDate('')
                setTime('')
              }}
              className="text-[11px] text-muted hover:text-ink shrink-0"
            >
              Quitar
            </button>
          )}
        </div>
      ) : (
        date && (
          <div className="flex items-center justify-between gap-2 text-xs text-muted">
            <label className="flex items-center gap-1.5">
              <span>Hora (opcional):</span>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                aria-label="Hora opcional"
                className="w-24 rounded-lg border border-line bg-surface-strong px-2 py-0.5 text-xs text-ink outline-none focus:border-accent"
              />
            </label>
            {time && (
              <button
                type="button"
                onClick={() => setTime('')}
                className="text-[11px] text-muted hover:text-ink"
              >
                Sin hora
              </button>
            )}
          </div>
        )
      )}

      <div className="flex items-center gap-2">
        {!lockSubject && (
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            aria-label="Asignatura"
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface-strong px-2 py-1 text-xs outline-none focus:border-accent"
          >
            <option value="">Sin asignatura</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          onClick={() => {
            const next = !effectiveIsExam
            setUserToggledExam(true)
            setIsExam(next)
            if (next && !date) setCustom(true)
          }}
          title="Marcar como examen (se sincroniza con la Agenda)"
          aria-pressed={effectiveIsExam}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition ${
            effectiveIsExam
              ? 'bg-accent-strong text-bg'
              : 'bg-accent-soft text-muted hover:text-ink'
          } ${lockSubject ? 'mr-auto' : ''}`}
        >
          <GraduationCap size={13} /> Examen
        </button>
        {editing && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancelar"
            className="rounded-lg bg-accent-soft p-1.5 text-muted transition hover:text-ink"
          >
            <X size={16} />
          </button>
        )}
        <button
          type="submit"
          aria-label={editing ? 'Guardar' : 'Añadir'}
          disabled={!title.trim()}
          className="shrink-0 rounded-lg bg-accent p-2.5 text-bg transition hover:scale-105 disabled:opacity-50 disabled:hover:scale-100 sm:p-1.5"
        >
          {editing ? <Check size={16} /> : <Plus size={16} />}
        </button>
      </div>
    </form>
  )
}
