import { useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  FileText,
  ListPlus,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2
} from 'lucide-react'
import type { FullSubject } from '../../lib/subjects'
import { topicCompletedPhases, topicCompletedUnits, topicCounts } from '../../lib/subjects'
import { daysLeft, localDateStr } from '../../lib/dates'
import type { PrioritizeScheduleRequest, Reminder, TopicPhases } from '../../shared/types'
import SpacedRepetitionModal from '../ai/SpacedRepetitionModal'

interface TopicChecklistProps {
  subject: FullSubject
  exams?: Reminder[]
  onUpdateTopics: (topics: FullSubject['topics']) => void
  onUpdateTargetVueltas?: (target: number) => void
}

type TopicFilter = 'all' | 'weak' | 'pending' | 'inProgress' | 'completed'

export default function TopicChecklist({
  subject,
  exams = [],
  onUpdateTopics,
  onUpdateTargetVueltas
}: TopicChecklistProps): React.JSX.Element {
  const [newTitle, setNewTitle] = useState('')
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkText, setBulkText] = useState('')
  const [bulkCount, setBulkCount] = useState('10')
  const [extractingPdf, setExtractingPdf] = useState(false)
  const [extractError, setExtractError] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')
  const [filter, setFilter] = useState<TopicFilter>('all')
  const [scheduleOpen, setScheduleOpen] = useState(false)

  const topics = subject.topics
  const counts = topicCounts(subject)
  const targetVueltas = Math.max(1, subject.targetVueltas ?? 1)
  const weakCount = useMemo(() => topics.filter((t) => Boolean(t.weak)).length, [topics])

  const scheduleRequest = useMemo<PrioritizeScheduleRequest>(() => {
    const todayIso = localDateStr()
    const upcomingExams = exams
      .filter((ex) => !ex.done && ex.date)
      .map((ex) => ({
        id: ex.id,
        title: ex.title,
        date: ex.date!,
        daysLeft: daysLeft(ex.date) ?? 0
      }))
      .filter((ex) => ex.daysLeft >= 0)
      .sort((a, b) => a.daysLeft - b.daysLeft)

    return {
      subjectName: subject.name,
      todayIso,
      targetVueltas,
      topics: topics.map((t) => ({
        id: t.id,
        title: t.title,
        weak: Boolean(t.weak),
        reviews: t.reviews ?? 0,
        targetVueltas,
        phases: t.phases,
        progressPct: Math.min(
          100,
          Math.round((topicCompletedUnits(t, targetVueltas) / targetVueltas) * 100)
        )
      })),
      exams: upcomingExams
    }
  }, [subject.name, targetVueltas, topics, exams])

  const makeTopic = (title: string): FullSubject['topics'][number] => ({
    id: crypto.randomUUID(),
    title,
    status: 'todo' as const,
    reviews: 0,
    phases: {
      read: false,
      summary: false,
      reviewed: false
    }
  })

  const addManyTitles = (titles: string[]): void => {
    const cleaned = titles.map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean)
    if (!cleaned.length) return
    onUpdateTopics([...topics, ...cleaned.map(makeTopic)])
  }

  const handleAddTopic = (e: React.FormEvent): void => {
    e.preventDefault()
    const trimmed = newTitle.trim()
    if (!trimmed) return
    onUpdateTopics([...topics, makeTopic(trimmed)])
    setNewTitle('')
  }

  const handleGenerateNumbered = (): void => {
    const n = Math.min(60, Math.max(1, Math.round(Number(bulkCount) || 0)))
    if (!n) return
    const startIdx = topics.length + 1
    const generated = Array.from({ length: n }, (_, i) => `Tema ${startIdx + i}`)
    addManyTitles(generated)
    setBulkOpen(false)
  }

  const handleAddBulkLines = (e: React.FormEvent): void => {
    e.preventDefault()
    const lines = bulkText.split(/\r?\n/)
    addManyTitles(lines)
    setBulkText('')
    setExtractError(null)
    setBulkOpen(false)
  }

  const handleExtractFromPdf = async (): Promise<void> => {
    setExtractError(null)
    const picked = await window.api.pdf.pick(false)
    const file = picked[0]
    if (!file) return
    setExtractingPdf(true)
    try {
      const res = await window.api.ai.extractSyllabus({
        subjectName: subject.name,
        pdfPath: file.path
      })
      if (!res.ok) {
        setExtractError(res.error.message)
        return
      }
      setBulkText((prev) =>
        prev.trim() ? `${prev.trim()}\n${res.data.topics.join('\n')}` : res.data.topics.join('\n')
      )
    } catch {
      setExtractError('No se pudo extraer el temario del PDF seleccionado.')
    } finally {
      setExtractingPdf(false)
    }
  }

  const moveTopic = (topicId: string, dir: -1 | 1): void => {
    const idx = topics.findIndex((t) => t.id === topicId)
    const target = idx + dir
    if (idx < 0 || target < 0 || target >= topics.length) return
    const next = [...topics]
    const [picked] = next.splice(idx, 1)
    next.splice(target, 0, picked)
    onUpdateTopics(next)
  }

  const handleTogglePhase = (topicId: string, phase: keyof TopicPhases): void => {
    const updated = topics.map((t) => {
      if (t.id !== topicId) return t
      const nextPhases = {
        ...t.phases,
        [phase]: !t.phases[phase]
      }
      return {
        ...t,
        phases: nextPhases
      }
    })
    onUpdateTopics(updated)
  }

  const handleToggleFullTopic = (topicId: string): void => {
    const updated = topics.map((t) => {
      if (t.id !== topicId) return t
      const rev = t.reviews ?? 0
      const isComplete =
        rev >= targetVueltas || (targetVueltas === 1 && topicCompletedPhases(t) === 3)
      if (isComplete) {
        return {
          ...t,
          status: 'todo' as const,
          reviews: 0,
          phases: {
            read: false,
            summary: false,
            reviewed: false
          }
        }
      }
      return {
        ...t,
        status: 'done' as const,
        reviews: Math.max(rev, targetVueltas),
        phases: {
          read: true,
          summary: true,
          reviewed: true
        }
      }
    })
    onUpdateTopics(updated)
  }

  const handleStepReviews = (topicId: string, delta: number): void => {
    const updated = topics.map((t) => {
      if (t.id !== topicId) return t
      const prevRev = t.reviews ?? 0
      const nextRev = Math.max(0, prevRev + delta)
      const meetsTarget = nextRev >= targetVueltas
      // Solo en la primera vuelta (0 -> 1+) se marca «Leído» automáticamente;
      // Resumen/Apuntes y Repasado quedan siempre bajo control manual.
      const nextPhases = prevRev === 0 && nextRev > 0 ? { ...t.phases, read: true } : t.phases
      return {
        ...t,
        reviews: nextRev,
        phases: nextPhases,
        status: meetsTarget ? ('done' as const) : nextRev > 0 ? ('doing' as const) : t.status
      }
    })
    onUpdateTopics(updated)
  }

  const handleToggleWeak = (topicId: string): void => {
    onUpdateTopics(topics.map((t) => (t.id === topicId ? { ...t, weak: !t.weak } : t)))
  }

  const handleDeleteTopic = (topicId: string, title: string): void => {
    if (confirm(`¿Eliminar el tema "${title}"?`)) {
      onUpdateTopics(topics.filter((t) => t.id !== topicId))
    }
  }

  const startEditing = (id: string, title: string): void => {
    setEditingId(id)
    setEditingTitle(title)
  }

  const saveEditing = (id: string): void => {
    if (editingTitle.trim()) {
      onUpdateTopics(topics.map((t) => (t.id === id ? { ...t, title: editingTitle.trim() } : t)))
    }
    setEditingId(null)
  }

  const visibleTopics = topics.filter((t) => {
    const rev = t.reviews ?? 0
    const c = topicCompletedPhases(t)
    const isCompleted = rev >= targetVueltas || (targetVueltas === 1 && c === 3)
    const isInProgress = !isCompleted && (rev > 0 || c > 0)
    if (filter === 'weak') return Boolean(t.weak)
    if (filter === 'completed') return isCompleted
    if (filter === 'inProgress') return isInProgress
    if (filter === 'pending') return !isCompleted && !isInProgress
    return true
  })

  return (
    <section className="glass space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">Planificación y Temario</h2>
          <p className="text-xs text-muted">
            Define tu objetivo de vueltas. Cada tema calculará su porcentaje y estado en función a
            las que lleves.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector interactivo de objetivo de vueltas */}
          <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs shadow-2xs">
            <span className="font-semibold text-ink">🎯 Objetivo:</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onUpdateTargetVueltas?.(Math.max(1, targetVueltas - 1))}
                disabled={targetVueltas <= 1}
                aria-label="Disminuir objetivo de vueltas"
                title="Disminuir objetivo de vueltas"
                className="rounded-md border border-line/60 bg-surface-strong p-1 text-muted transition hover:bg-accent-soft hover:text-ink disabled:opacity-30"
              >
                <Minus size={12} />
              </button>
              <span className="min-w-6 text-center font-bold text-accent-strong">
                {targetVueltas}
              </span>
              <button
                type="button"
                onClick={() => onUpdateTargetVueltas?.(Math.min(20, targetVueltas + 1))}
                aria-label="Aumentar objetivo de vueltas"
                title="Aumentar objetivo de vueltas"
                className="rounded-md border border-line/60 bg-surface-strong p-1 text-muted transition hover:bg-accent-soft hover:text-ink"
              >
                <Plus size={12} />
              </button>
            </div>
            <span className="text-[11px] text-muted">
              {targetVueltas === 1 ? 'vuelta' : 'vueltas'}
            </span>
          </div>

          {counts.total > 0 && (
            <button
              type="button"
              onClick={() => setScheduleOpen(true)}
              title="Analiza temas flojos y pendientes junto a tus exámenes para sugerir un plan con repetición espaciada"
              className="flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-bg shadow-xs transition hover:opacity-90"
            >
              <Sparkles size={14} />
              <span>Planificar repaso</span>
            </button>
          )}

          {counts.total > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded-lg bg-accent-soft px-2.5 py-1 font-semibold text-accent-strong">
                ✓ {counts.completed}/{counts.total} completados
              </span>
              {counts.inProgress > 0 && (
                <span className="rounded-lg bg-surface-strong px-2.5 py-1 text-muted">
                  {counts.inProgress} en curso
                </span>
              )}
              <span className="rounded-lg bg-surface-strong px-2.5 py-1 font-medium text-ink">
                🔁 {counts.totalReviews}/{counts.totalTargetVueltas} vueltas (
                {counts.vueltasProgressPct}%)
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Formulario para añadir nuevo tema o pegar varios de golpe */}
      <form onSubmit={handleAddTopic} className="flex flex-wrap gap-2">
        <input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text')
            if (pasted.includes('\n')) {
              e.preventDefault()
              addManyTitles(pasted.split(/\r?\n/))
            }
          }}
          placeholder="Nombre del nuevo tema (o pega varias líneas del programa para crearlas de golpe)"
          aria-label="Nombre del nuevo tema"
          className="min-w-48 flex-1 rounded-xl border border-line bg-surface-strong px-3.5 py-2 text-sm outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={!newTitle.trim()}
          className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-bg transition hover:opacity-90 disabled:opacity-50"
        >
          <Plus size={16} /> Añadir tema
        </button>
        <button
          type="button"
          onClick={() => setBulkOpen((o) => !o)}
          aria-expanded={bulkOpen}
          title="Añadir muchos temas de golpe o generar Tema 1…N"
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
            bulkOpen
              ? 'border-accent bg-accent-soft text-accent-strong'
              : 'border-line bg-surface text-muted hover:text-ink'
          }`}
        >
          <ListPlus size={15} /> En lote
        </button>
      </form>

      {bulkOpen && (
        <div className="space-y-3 rounded-xl border border-accent/40 bg-surface-strong/90 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-2.5">
            <span className="font-medium text-ink">Generar temas numerados rápido:</span>
            <div className="flex items-center gap-1.5">
              <span className="text-muted">Añadir</span>
              <input
                type="number"
                min={1}
                max={60}
                value={bulkCount}
                onChange={(e) => setBulkCount(e.target.value)}
                aria-label="Cantidad de temas a generar"
                className="w-14 rounded-lg border border-line bg-surface px-2 py-1 text-center font-semibold outline-none focus:border-accent"
              />
              <span className="text-muted">temas</span>
              <button
                type="button"
                onClick={handleGenerateNumbered}
                className="rounded-lg bg-accent px-3 py-1 font-semibold text-bg hover:opacity-90"
              >
                Generar
              </button>
            </div>
          </div>

          <form onSubmit={handleAddBulkLines} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-muted">
                O pega el índice de tu guía docente (un tema por línea):
              </label>
              <button
                type="button"
                disabled={extractingPdf}
                onClick={() => void handleExtractFromPdf()}
                className="flex items-center gap-1.5 rounded-lg bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent-strong transition hover:bg-accent hover:text-bg disabled:opacity-50"
              >
                {extractingPdf ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Sparkles size={12} />
                )}
                <span>{extractingPdf ? 'Extrayendo temas…' : 'Extraer de un PDF con IA'}</span>
              </button>
            </div>
            {extractError && <p className="text-[11px] text-red-400">{extractError}</p>}
            <textarea
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              rows={4}
              aria-label="Índice de temas, uno por línea"
              placeholder={
                'Tema 1: Introducción\nTema 2: Sistema nervioso\nTema 3: Aparato cardiovascular'
              }
              className="w-full resize-y rounded-xl border border-line bg-surface p-2.5 text-xs outline-none focus:border-accent"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="rounded-lg bg-surface px-3 py-1 text-muted hover:text-ink"
              >
                Cerrar
              </button>
              <button
                type="submit"
                disabled={!bulkText.trim()}
                className="rounded-lg bg-accent px-3.5 py-1 font-semibold text-bg disabled:opacity-45"
              >
                Añadir líneas
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Filtros por estado del tema */}
      {topics.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-2.5">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar temas">
            {(
              [
                { id: 'all', label: `Todos (${counts.total})` },
                ...(weakCount > 0 ? [{ id: 'weak' as const, label: `Flojos (${weakCount})` }] : []),
                { id: 'pending', label: `Pendientes (${counts.pending})` },
                { id: 'inProgress', label: `En curso (${counts.inProgress})` },
                { id: 'completed', label: `Dominados (${counts.completed})` }
              ] as { id: TopicFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  filter === f.id ? 'bg-accent text-bg' : 'bg-surface text-muted hover:text-ink'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-[11px] text-muted">
            <span>
              📖 Leídos: {counts.readCount}/{counts.total}
            </span>
            <span>
              📝 Resumen: {counts.summaryCount}/{counts.total}
            </span>
            <span>
              🔁 Repasados: {counts.reviewedCount}/{counts.total}
            </span>
          </div>
        </div>
      )}

      {/* Lista de temas */}
      {topics.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-8 text-center">
          <BookOpen size={28} className="mx-auto mb-2 text-muted opacity-60" />
          <p className="text-sm font-medium text-ink">Aún no hay temas añadidos</p>
          <p className="text-xs text-muted mt-1">
            Escribe el nombre del primer tema arriba para que el progreso se calcule por temario.
          </p>
        </div>
      ) : visibleTopics.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
          No hay temas en este filtro.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {visibleTopics.map((t) => {
            const index = topics.findIndex((x) => x.id === t.id)
            const completedPhases = topicCompletedPhases(t)
            const rev = t.reviews ?? 0
            const isTargetMet =
              rev >= targetVueltas || (targetVueltas === 1 && completedPhases === 3)

            const topicPct = Math.min(
              100,
              Math.round((topicCompletedUnits(t, targetVueltas) / targetVueltas) * 100)
            )

            return (
              <li
                key={t.id}
                className={`group rounded-xl border p-3 transition ${
                  isTargetMet
                    ? 'border-accent/60 bg-accent-soft/25'
                    : rev > 0 || completedPhases > 0
                      ? 'border-line bg-surface-strong/80'
                      : 'border-line/70 bg-surface-strong/50 hover:bg-surface-strong'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleToggleFullTopic(t.id)}
                      aria-pressed={isTargetMet}
                      aria-label={
                        isTargetMet
                          ? `Desmarcar ${t.title}`
                          : `Marcar ${t.title} como objetivo cumplido`
                      }
                      title={
                        isTargetMet
                          ? 'Desmarcar tema y reiniciar vueltas'
                          : `Marcar objetivo cumplido (${targetVueltas} ${targetVueltas === 1 ? 'vuelta' : 'vueltas'})`
                      }
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-semibold transition ${
                        isTargetMet
                          ? 'bg-accent text-bg shadow-xs'
                          : 'bg-accent-soft text-accent-strong hover:bg-accent hover:text-bg'
                      }`}
                    >
                      {isTargetMet ? <Check size={13} strokeWidth={3} /> : index + 1}
                    </button>

                    {editingId === t.id ? (
                      <input
                        value={editingTitle}
                        autoFocus
                        aria-label="Nuevo nombre del tema"
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onBlur={() => saveEditing(t.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveEditing(t.id)
                          if (e.key === 'Escape') setEditingId(null)
                        }}
                        className="min-w-0 flex-1 rounded-lg border border-accent bg-surface-strong px-2 py-0.5 text-sm font-medium outline-none"
                      />
                    ) : (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={() => startEditing(t.id, t.title)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            startEditing(t.id, t.title)
                          }
                        }}
                        title="Haz clic para renombrar"
                        className="min-w-0 flex-1 cursor-pointer truncate rounded px-0.5 text-sm font-medium text-ink transition hover:text-accent-strong"
                      >
                        {t.title}
                      </span>
                    )}
                  </div>

                  {/* Botón rápido de estado + reordenar + eliminar */}
                  <div className="flex items-center gap-1">
                    {filter === 'all' && topics.length > 1 && (
                      <div className="mr-0.5 flex items-center opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                        <button
                          type="button"
                          onClick={() => moveTopic(t.id, -1)}
                          disabled={index === 0}
                          title="Subir tema"
                          aria-label="Subir tema"
                          className="rounded p-1 text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-25"
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveTopic(t.id, 1)}
                          disabled={index === topics.length - 1}
                          title="Bajar tema"
                          aria-label="Bajar tema"
                          className="rounded p-1 text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-25"
                        >
                          <ArrowDown size={12} />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleWeak(t.id)}
                      aria-pressed={Boolean(t.weak)}
                      title={
                        t.weak
                          ? 'Marcado como tema flojo (pulsa para quitar)'
                          : 'Marcar como tema flojo para que la IA lo priorice en el repaso'
                      }
                      className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition ${
                        t.weak
                          ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
                          : 'border-transparent bg-surface text-muted hover:border-amber-400/40 hover:text-amber-300'
                      }`}
                    >
                      <AlertCircle size={11} />
                      <span>Flojo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleFullTopic(t.id)}
                      title={
                        isTargetMet
                          ? 'Volver a pendiente'
                          : `Marcar objetivo cumplido (${targetVueltas} ${targetVueltas === 1 ? 'vuelta' : 'vueltas'})`
                      }
                      className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                        isTargetMet
                          ? 'bg-accent text-bg shadow-2xs'
                          : rev > 0 || completedPhases > 0
                            ? 'bg-accent-soft text-accent-strong hover:bg-accent hover:text-bg'
                            : 'bg-line/50 text-muted hover:bg-accent-soft hover:text-accent-strong'
                      }`}
                    >
                      <CheckCircle2 size={11} />
                      <span>
                        {isTargetMet
                          ? `Objetivo cumplido (${rev >= targetVueltas ? rev : targetVueltas}/${targetVueltas})`
                          : rev > 0 || completedPhases > 0
                            ? `En curso (${topicPct}% · ${rev}/${targetVueltas})`
                            : 'Pendiente'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteTopic(t.id, t.title)}
                      aria-label="Eliminar tema"
                      className="rounded-lg p-1 text-muted transition hover:bg-accent-soft hover:text-red-400"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Mini barra de progreso del tema */}
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-line/50">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${topicPct}%`,
                      backgroundColor: subject.color
                    }}
                  />
                </div>

                {/* Fases de estudio del tema + contador de vueltas de repaso */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <PhaseCheckbox
                      label="1. Leído"
                      icon={<BookOpen size={12} />}
                      checked={t.phases.read}
                      onChange={() => handleTogglePhase(t.id, 'read')}
                    />
                    <PhaseCheckbox
                      label="2. Resumen / Apuntes"
                      icon={<FileText size={12} />}
                      checked={t.phases.summary}
                      onChange={() => handleTogglePhase(t.id, 'summary')}
                    />
                    <PhaseCheckbox
                      label="3. Repasado"
                      icon={<RefreshCw size={12} />}
                      checked={t.phases.reviewed}
                      onChange={() => handleTogglePhase(t.id, 'reviewed')}
                    />
                  </div>

                  {/* Contador de vueltas de estudio */}
                  <div
                    className={`flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] transition ${
                      rev >= targetVueltas
                        ? 'border-accent bg-accent-soft/40 font-semibold text-accent-strong shadow-2xs'
                        : 'border-line/70 bg-surface text-muted'
                    }`}
                  >
                    <span>Vueltas:</span>
                    <button
                      type="button"
                      onClick={() => handleStepReviews(t.id, -1)}
                      disabled={rev <= 0}
                      aria-label="Restar vuelta de repaso"
                      className="rounded p-0.5 hover:bg-accent-soft hover:text-ink disabled:opacity-30"
                    >
                      <Minus size={11} />
                    </button>
                    <strong className="min-w-6 text-center text-ink">
                      {rev}/{targetVueltas}
                    </strong>
                    <button
                      type="button"
                      onClick={() => handleStepReviews(t.id, 1)}
                      aria-label="Sumar vuelta de repaso"
                      className="rounded p-0.5 hover:bg-accent-soft hover:text-ink"
                    >
                      <Plus size={11} />
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <SpacedRepetitionModal
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        request={scheduleRequest}
      />
    </section>
  )
}

function PhaseCheckbox({
  label,
  icon,
  checked,
  onChange
}: {
  label: string
  icon: React.ReactNode
  checked: boolean
  onChange: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={onChange}
      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
        checked
          ? 'bg-accent text-bg shadow-xs'
          : 'bg-surface border border-line text-muted hover:border-accent hover:text-ink'
      }`}
    >
      <span
        className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm border ${
          checked ? 'border-bg bg-bg text-accent' : 'border-line bg-surface-strong'
        }`}
      >
        {checked && <Check size={10} strokeWidth={3} />}
      </span>
      {icon}
      <span>{label}</span>
    </button>
  )
}
