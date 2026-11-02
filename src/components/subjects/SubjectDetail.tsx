import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  Award,
  BookOpen,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  GraduationCap,
  LayoutGrid,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  StickyNote,
  Trash2,
  TrendingUp,
  Upload
} from 'lucide-react'
import type { PdfDocMeta, TopicPhases } from '../../shared/types'
import type { FullSubject } from '../../lib/subjects'
import { daysLabel, daysLeft, formatFullDate, formatMinutes, localDateStr } from '../../lib/dates'
import { getNoteDisplay, sortNotes } from '../../lib/notes'
import { addDocByPath, listDocs } from '../../lib/pdfStore'
import {
  fmtScore,
  nextExam,
  practiceStats,
  subjectExams,
  topicCompletedPhases,
  topicCounts
} from '../../lib/subjects'
import { useData } from '../../context/DataContext'
import { usePomodoro } from '../../context/PomodoroContext'
import TopicChecklist from './TopicChecklist'
import PracticeTracker from './PracticeTracker'
import SubjectNotes from './SubjectNotes'
import StudySpace from './pdf/StudySpace'

const COLORS = ['#b8a4f0', '#f0a4c0', '#9fe0c4', '#9fcdf0', '#f0bfa0', '#f0e09f']

export type DetailTab = 'overview' | 'docs' | 'topics' | 'notes' | 'practice'

interface SubjectDetailProps {
  subject: FullSubject
  initialTab?: DetailTab
  initialNoteId?: string | null
  initialDocId?: string | null
  onBack: () => void
  onOpenNotes?: (opts: { noteId?: string; subjectId?: string }) => void
}

const fmtSize = (b: number): string =>
  b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`

function readSavedPdfPage(docId: string): number | null {
  try {
    const raw = Number(localStorage.getItem(`study-center:pdf-page:${docId}`))
    return Number.isFinite(raw) && raw >= 1 ? Math.round(raw) : null
  } catch {
    return null
  }
}

function readLastActivePdf(subjectId: string): string | null {
  try {
    return localStorage.getItem(`study-center:pdf-active:${subjectId}`)
  } catch {
    return null
  }
}

export default function SubjectDetail({
  subject,
  initialTab = 'overview',
  initialNoteId = null,
  initialDocId = null,
  onBack,
  onOpenNotes
}: SubjectDetailProps): React.JSX.Element {
  const {
    notes,
    reminders,
    sessions,
    updateSubject,
    deleteSubject,
    addNote,
    addReminder,
    updateReminder,
    deleteReminder
  } = useData()
  const pomo = usePomodoro()

  const [activeTab, setActiveTab] = useState<DetailTab>(initialTab)
  const [targetNoteId, setTargetNoteId] = useState<string | null>(initialNoteId)
  const [targetDocId, setTargetDocId] = useState<string | null>(initialDocId)

  const [editingTitle, setEditingTitle] = useState(false)
  const [name, setName] = useState(subject.name)
  const [colorPickerOpen, setColorPickerOpen] = useState(false)

  // Documentos PDF para acceso visual rápido
  const [docs, setDocs] = useState<PdfDocMeta[]>([])
  const [uploadingPdf, setUploadingPdf] = useState(false)
  const [pdfDropActive, setPdfDropActive] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)

  // Apunte rápido desde la vista general
  const [quickNoteText, setQuickNoteText] = useState('')

  // Formulario rápido para convocar un examen real de esta asignatura
  const [examFormOpen, setExamFormOpen] = useState(false)
  const [examTitle, setExamTitle] = useState('')
  const [examDate, setExamDate] = useState(localDateStr())
  const [examTime, setExamTime] = useState('')

  useEffect(() => {
    let cancelled = false
    listDocs(subject.id)
      .then((list) => {
        if (!cancelled) setDocs(list)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [subject.id])

  const studyMinutes = useMemo(
    () => sessions.filter((s) => s.subjectId === subject.id).reduce((acc, s) => acc + s.minutes, 0),
    [sessions, subject.id]
  )

  const subjectNotesList = useMemo(
    () => sortNotes(notes.filter((n) => n.subjectId === subject.id)),
    [notes, subject.id]
  )

  const examsList = useMemo(() => subjectExams(reminders, subject.id), [reminders, subject.id])
  const counts = useMemo(() => topicCounts(subject), [subject])
  const pStats = useMemo(() => practiceStats(subject.practice), [subject.practice])

  const upcoming = nextExam(reminders, subject.id)
  const upcomingDays = upcoming ? daysLeft(upcoming.date) : null
  const isStudyingThis = pomo.running && pomo.subjectId === subject.id

  // Próximos temas a estudiar: primero los que ya están empezados, luego los pendientes
  const nextTopics = useMemo(() => {
    const inProg = subject.topics.filter((t) => {
      const c = topicCompletedPhases(t)
      return c > 0 && c < 3
    })
    const pend = subject.topics.filter((t) => topicCompletedPhases(t) === 0)
    return [...inProg, ...pend].slice(0, 4)
  }, [subject.topics])

  const openPdfInViewer = (docId: string | null): void => {
    if (docId) {
      try {
        localStorage.setItem(`study-center:pdf-active:${subject.id}`, docId)
      } catch {
        /* ignore */
      }
    }
    setTargetDocId(docId)
    setActiveTab('docs')
  }

  const addPdfInfos = async (
    infos: { path: string; name: string; size: number }[]
  ): Promise<void> => {
    if (!infos.length) return
    setUploadingPdf(true)
    setPdfError(null)
    let newestId: string | null = null
    try {
      const { countPages } = await import('../../lib/pdfjs')
      const known = new Set(docs.map((d) => d.path))
      for (const info of infos) {
        if (!info.name.toLowerCase().endsWith('.pdf')) {
          setPdfError(`«${info.name}» no es un archivo PDF.`)
          continue
        }
        if (known.has(info.path)) {
          newestId = docs.find((d) => d.path === info.path)?.id ?? newestId
          continue
        }
        const bytes = await window.api.pdf.read(info.path)
        if (!bytes) {
          setPdfError(`No se pudo leer «${info.name}».`)
          continue
        }
        const pages = await countPages(new Blob([bytes as BlobPart]))
        const created = await addDocByPath(subject.id, info, pages)
        newestId = created.id
        known.add(info.path)
      }
      const updated = await listDocs(subject.id)
      setDocs(updated)
      if (newestId) openPdfInViewer(newestId)
    } catch {
      setPdfError('No se pudo abrir el PDF seleccionado.')
    } finally {
      setUploadingPdf(false)
    }
  }

  const handlePickPdf = async (): Promise<void> => {
    const picked = await window.api.pdf.pick()
    await addPdfInfos(picked)
  }

  const handleDropPdf = (files: FileList): void => {
    const infos = Array.from(files)
      .map((f) => ({ path: window.api.pdf.pathOf(f), name: f.name, size: f.size }))
      .filter((i) => i.path)
    void addPdfInfos(infos)
  }

  const handleToggleTopicPhase = (topicId: string, phase: keyof TopicPhases): void => {
    const updated = subject.topics.map((t) => {
      if (t.id !== topicId) return t
      const nextPhases = { ...t.phases, [phase]: !t.phases[phase] }
      const doneCount =
        (nextPhases.read ? 1 : 0) + (nextPhases.summary ? 1 : 0) + (nextPhases.reviewed ? 1 : 0)
      return {
        ...t,
        phases: nextPhases,
        status:
          doneCount === 3
            ? ('done' as const)
            : doneCount > 0
              ? ('doing' as const)
              : ('todo' as const)
      }
    })
    updateSubject(subject.id, { topics: updated })
  }

  const handleQuickNoteSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    const clean = quickNoteText.trim()
    if (!clean) return
    addNote(subject.id, { content: clean })
    setQuickNoteText('')
  }

  const handleQuickSimulacro = (): void => {
    updateSubject(subject.id, {
      practice: [
        { id: crypto.randomUUID(), examId: null, date: localDateStr(), score: null, max: 10 },
        ...subject.practice
      ]
    })
  }

  const handleAddSubjectExam = (e: React.FormEvent): void => {
    e.preventDefault()
    const clean = examTitle.trim() || `Examen de ${subject.name}`
    if (!examDate) return
    addReminder({
      title: clean,
      date: examDate,
      time: examTime || null,
      isExam: true,
      subjectId: subject.id
    })
    setExamTitle('')
    setExamTime('')
    setExamFormOpen(false)
  }

  const handleToggleSubjectPomodoro = (): void => {
    if (isStudyingThis) {
      pomo.pause()
      return
    }
    pomo.setSubjectId(subject.id)
    if (pomo.phase !== 'study') pomo.setPhase('study')
    pomo.start()
  }

  const handleSaveTitle = (): void => {
    if (name.trim()) {
      updateSubject(subject.id, { name: name.trim() })
    } else {
      setName(subject.name)
    }
    setEditingTitle(false)
  }

  const handleChangeColor = (newColor: string): void => {
    updateSubject(subject.id, { color: newColor })
    setColorPickerOpen(false)
  }

  const handleDelete = (): void => {
    const extra = subjectNotesList.length
      ? `\nSus ${subjectNotesList.length} notas se conservarán sin asignatura.`
      : ''
    if (confirm(`¿Eliminar la asignatura "${subject.name}"?${extra}`)) {
      deleteSubject(subject.id)
      onBack()
    }
  }

  const handleDocsChanged = useCallback((updated: PdfDocMeta[]) => {
    setDocs(updated)
  }, [])

  const lastActiveDocId = readLastActivePdf(subject.id)

  return (
    <div className="space-y-5 pb-20">
      {/* Barra superior: volver + Pomodoro + eliminar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="group flex items-center gap-2 rounded-xl bg-surface px-3.5 py-2 text-sm font-medium text-muted transition hover:bg-surface-strong hover:text-ink"
        >
          <ArrowLeft size={16} className="transition group-hover:-translate-x-1" />
          <span>Asignaturas</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleSubjectPomodoro}
            title="Asignar esta asignatura al Pomodoro e iniciar/pausar"
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              isStudyingThis
                ? 'bg-accent text-bg shadow-xs'
                : 'bg-accent-soft text-accent-strong hover:bg-accent hover:text-bg'
            }`}
          >
            {isStudyingThis ? <Pause size={13} /> : <Play size={13} />}
            <span>{isStudyingThis ? 'Estudiando ahora (Pausar)' : 'Estudiar con Pomodoro'}</span>
          </button>

          <button
            type="button"
            onClick={handleDelete}
            aria-label="Eliminar asignatura"
            title="Eliminar esta asignatura"
            className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs text-muted transition hover:border-red-400 hover:text-red-500"
          >
            <Trash2 size={14} />
            <span className="hidden sm:inline">Eliminar</span>
          </button>
        </div>
      </div>

      {/* Cabecera limpia y visual de la asignatura */}
      <motion.header
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass relative overflow-hidden border-t-4 p-5"
        style={{ borderTopColor: subject.color }}
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            {/* Selector de color */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setColorPickerOpen((o) => !o)}
                title="Cambiar color de la asignatura"
                className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-surface shadow-sm transition hover:scale-110"
                style={{ backgroundColor: subject.color }}
              />
              {colorPickerOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setColorPickerOpen(false)} />
                  <div className="absolute top-11 left-0 z-20 flex gap-1.5 rounded-xl border border-line bg-surface-strong p-2 shadow-lg">
                    {COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => handleChangeColor(c)}
                        aria-label={`Color ${c}`}
                        className="h-6 w-6 rounded-full transition hover:scale-110"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="min-w-0 flex-1">
              {editingTitle ? (
                <input
                  value={name}
                  autoFocus
                  onChange={(e) => setName(e.target.value)}
                  onBlur={handleSaveTitle}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveTitle()
                    if (e.key === 'Escape') {
                      setName(subject.name)
                      setEditingTitle(false)
                    }
                  }}
                  className="w-full max-w-md rounded-lg border border-accent bg-surface-strong px-2 py-0.5 text-2xl font-bold outline-none"
                />
              ) : (
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-2xl font-bold text-ink">{subject.name}</h1>
                  <button
                    type="button"
                    onClick={() => setEditingTitle(true)}
                    title="Editar nombre"
                    className="rounded-lg p-1 text-muted transition hover:text-ink"
                  >
                    <Pencil size={15} />
                  </button>
                </div>
              )}

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-strong/80 px-2.5 py-0.5 font-medium text-ink">
                  <Clock size={12} className="text-accent-strong" />
                  {formatMinutes(studyMinutes)} de estudio
                </span>

                {upcoming && upcomingDays !== null && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('practice')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-0.5 font-semibold text-accent-strong transition hover:opacity-90"
                  >
                    <GraduationCap size={13} />
                    <span>
                      {upcoming.title} · {daysLabel(upcomingDays)}
                      {upcoming.time ? ` (${upcoming.time})` : ''}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Progreso visual compacto */}
          <div className="flex min-w-56 flex-col gap-1.5 md:items-end">
            <div className="flex w-full items-baseline justify-between gap-3">
              <span className="text-xs font-medium text-muted">
                {counts.total > 0 ? 'Dominio del temario' : 'Progreso general'}
              </span>
              <span className="text-2xl font-bold tabular-nums" style={{ color: subject.color }}>
                {subject.progress}%
              </span>
            </div>

            {counts.total > 0 ? (
              <>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-line/60">
                  <div
                    className="h-full transition-all duration-500"
                    style={{
                      width: `${Math.round((counts.completed / counts.total) * 100)}%`,
                      backgroundColor: subject.color
                    }}
                    title={`${counts.completed} temas dominados`}
                  />
                  <div
                    className="h-full opacity-45 transition-all duration-500"
                    style={{
                      width: `${Math.round((counts.inProgress / counts.total) * 100)}%`,
                      backgroundColor: subject.color
                    }}
                    title={`${counts.inProgress} temas en curso`}
                  />
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] text-muted">
                  <span>
                    📖 {counts.readCount}/{counts.total}
                  </span>
                  <span>·</span>
                  <span>
                    📝 {counts.summaryCount}/{counts.total}
                  </span>
                  <span>·</span>
                  <span>
                    🔁 {counts.reviewedCount}/{counts.total}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex w-full items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateSubject(subject.id, { progress: Math.max(0, subject.progress - 10) })
                  }
                  className="rounded-lg border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-muted hover:text-ink"
                >
                  −10%
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={subject.progress}
                  onChange={(e) => updateSubject(subject.id, { progress: Number(e.target.value) })}
                  aria-label="Ajustar progreso manual"
                  className="flex-1 accent-(--accent)"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateSubject(subject.id, { progress: Math.min(100, subject.progress + 10) })
                  }
                  className="rounded-lg border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-muted hover:text-ink"
                >
                  +10%
                </button>
              </div>
            )}
          </div>
        </div>
      </motion.header>

      {/* Barra de secciones visual y directa */}
      <nav
        aria-label="Secciones de la asignatura"
        className="grid grid-cols-2 gap-2 sm:grid-cols-5"
      >
        <SectionNavCard
          active={activeTab === 'overview'}
          onClick={() => setActiveTab('overview')}
          icon={<LayoutGrid size={16} />}
          label="Vista rápida"
          sublabel="Resumen visual"
          accentColor={subject.color}
        />
        <SectionNavCard
          active={activeTab === 'docs'}
          onClick={() => setActiveTab('docs')}
          icon={<FileText size={16} />}
          label="PDFs"
          sublabel={docs.length === 1 ? '1 documento' : `${docs.length} documentos`}
          badge={docs.length}
          accentColor={subject.color}
        />
        <SectionNavCard
          active={activeTab === 'topics'}
          onClick={() => setActiveTab('topics')}
          icon={<BookOpen size={16} />}
          label="Temario"
          sublabel={
            counts.total > 0 ? `${counts.completed}/${counts.total} listos` : 'Añadir temas'
          }
          badge={counts.total}
          accentColor={subject.color}
        />
        <SectionNavCard
          active={activeTab === 'notes'}
          onClick={() => setActiveTab('notes')}
          icon={<StickyNote size={16} />}
          label="Notas"
          sublabel={
            subjectNotesList.length === 1 ? '1 apunte' : `${subjectNotesList.length} apuntes`
          }
          badge={subjectNotesList.length}
          accentColor={subject.color}
        />
        <SectionNavCard
          active={activeTab === 'practice'}
          onClick={() => setActiveTab('practice')}
          icon={<GraduationCap size={16} />}
          label="Exámenes"
          sublabel={`${examsList.length} exám. · ${subject.practice.length} sim.`}
          badge={examsList.length + subject.practice.length}
          accentColor={subject.color}
        />
      </nav>

      {/* ── VISTA RÁPIDA: Todo ordenado, visual y de un vistazo ────────────── */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* 1. BLOQUE PROTAGONISTA: Botones visuales de PDFs */}
          <section
            onDragEnter={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault()
                setPdfDropActive(true)
              }
            }}
            onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setPdfDropActive(false)
            }}
            onDrop={(e) => {
              e.preventDefault()
              setPdfDropActive(false)
              handleDropPdf(e.dataTransfer.files)
            }}
            className={`glass space-y-3.5 p-5 transition ${
              pdfDropActive ? 'border-accent ring-2 ring-accent/40' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-gray-900 shadow-2xs"
                  style={{ backgroundColor: subject.color }}
                >
                  <FileText size={17} />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-ink">Documentos y Apuntes PDF</h2>
                  <p className="text-xs text-muted">
                    Haz clic en cualquier documento para abrirlo por donde ibas, o arrastra nuevos
                    PDFs aquí.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePickPdf()}
                  disabled={uploadingPdf}
                  className="flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-bg transition hover:opacity-90 disabled:opacity-50"
                >
                  <Upload size={14} />
                  <span>{uploadingPdf ? 'Añadiendo…' : 'Subir PDF'}</span>
                </button>
                {docs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openPdfInViewer(lastActiveDocId ?? docs[0]?.id ?? null)}
                    className="flex items-center gap-1 rounded-xl bg-surface-strong px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-accent-soft hover:text-accent-strong"
                  >
                    <span>Visor completo</span>
                    <ChevronRight size={14} />
                  </button>
                )}
              </div>
            </div>

            {pdfError && <p className="text-xs text-red-400">{pdfError}</p>}

            {docs.length === 0 ? (
              <button
                type="button"
                onClick={() => void handlePickPdf()}
                disabled={uploadingPdf}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line bg-surface/40 px-4 py-7 text-center transition hover:border-accent hover:bg-accent-soft/25"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent-strong">
                  <Upload size={20} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink">
                    Añade tu primer PDF de {subject.name}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    Apuntes, presentaciones o exámenes · Clic para elegir o arrastra el archivo
                  </p>
                </div>
              </button>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {docs.map((d) => {
                  const savedPage = readSavedPdfPage(d.id)
                  const totalPages = d.pages ?? null
                  const isLastRead = d.id === lastActiveDocId
                  const readPct =
                    savedPage && totalPages && totalPages > 0
                      ? Math.min(100, Math.round((savedPage / totalPages) * 100))
                      : 0
                  const cleanName = d.name.replace(/\.pdf$/i, '')

                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => openPdfInViewer(d.id)}
                      title={`Abrir «${d.name}»`}
                      className={`group relative flex items-center gap-3.5 overflow-hidden rounded-2xl border p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-accent hover:shadow-md ${
                        isLastRead
                          ? 'border-accent/60 bg-accent-soft/45'
                          : 'border-line bg-surface-strong/75 hover:bg-surface-strong'
                      }`}
                    >
                      {/* Icono visual tipo hoja PDF */}
                      <div
                        className="relative flex h-12 w-10 shrink-0 flex-col items-center justify-center rounded-xl border border-black/10 text-gray-900 shadow-2xs transition group-hover:scale-105"
                        style={{ backgroundColor: subject.color }}
                      >
                        <FileText size={18} strokeWidth={2.1} />
                        <span className="mt-0.5 text-[8px] font-extrabold tracking-wider uppercase">
                          PDF
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-ink group-hover:text-accent-strong">
                            {cleanName}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                          {savedPage && savedPage > 1 ? (
                            <span className="rounded-md bg-accent-soft px-1.5 py-0.2 font-semibold text-accent-strong">
                              Pág. {savedPage}
                              {totalPages ? ` / ${totalPages}` : ''}
                            </span>
                          ) : totalPages ? (
                            <span>{totalPages} págs.</span>
                          ) : null}
                          <span>·</span>
                          <span>{fmtSize(d.size)}</span>
                          {isLastRead && (
                            <span className="font-semibold text-accent-strong">· Reciente</span>
                          )}
                        </div>
                      </div>

                      <ChevronRight
                        size={16}
                        className="shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent-strong"
                      />

                      {/* Mini barra inferior de lectura si ya se empezó a leer */}
                      {readPct > 0 && savedPage && savedPage > 1 && (
                        <span
                          className="absolute bottom-0 left-0 h-1 transition-all"
                          style={{ width: `${readPct}%`, backgroundColor: subject.color }}
                        />
                      )}
                    </button>
                  )
                })}

                {/* Botón-tarjeta visual para añadir otro PDF */}
                <button
                  type="button"
                  onClick={() => void handlePickPdf()}
                  disabled={uploadingPdf}
                  className="flex min-h-18 items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-surface/35 p-3.5 text-xs font-semibold text-muted transition hover:border-accent hover:bg-accent-soft/30 hover:text-accent-strong"
                >
                  <Plus size={16} />
                  <span>Añadir otro PDF</span>
                </button>
              </div>
            )}
          </section>

          {/* 2. CUADRÍCULA VISUAL DE 2 COLUMNAS: Temario + Notas */}
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Tarjeta Vistazo Rápido: Temario */}
            <section className="glass flex flex-col justify-between space-y-3.5 p-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BookOpen size={17} className="text-accent-strong" />
                    <h2 className="text-base font-semibold text-ink">Siguientes temas</h2>
                    {counts.total > 0 && (
                      <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-strong">
                        {counts.completed}/{counts.total}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('topics')}
                    className="flex items-center gap-0.5 text-xs font-medium text-accent-strong hover:underline"
                  >
                    <span>Temario completo</span>
                    <ChevronRight size={14} />
                  </button>
                </div>

                {counts.total === 0 ? (
                  <div className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-muted">
                    Aún no has añadido temas a esta asignatura.
                    <div className="mt-2.5">
                      <button
                        type="button"
                        onClick={() => setActiveTab('topics')}
                        className="inline-flex items-center gap-1 rounded-xl bg-accent-soft px-3 py-1.5 font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
                      >
                        <Plus size={13} /> Crear temario
                      </button>
                    </div>
                  </div>
                ) : nextTopics.length === 0 ? (
                  <div className="rounded-xl bg-accent-soft/50 p-4 text-center text-xs text-accent-strong">
                    <p className="font-semibold">
                      ¡Has completado las 3 fases de todos los temas! 🎉
                    </p>
                    <p className="mt-0.5 text-muted">
                      {counts.totalReviews} vuelta(s) extra de repaso acumuladas.
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {nextTopics.map((t) => (
                      <li
                        key={t.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-line/70 bg-surface-strong/70 px-3 py-2"
                      >
                        <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink sm:text-sm">
                          {t.title}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          <QuickPhasePill
                            active={t.phases.read}
                            onClick={() => handleToggleTopicPhase(t.id, 'read')}
                            title="Leído"
                            emoji="📖"
                          />
                          <QuickPhasePill
                            active={t.phases.summary}
                            onClick={() => handleToggleTopicPhase(t.id, 'summary')}
                            title="Resumen"
                            emoji="📝"
                          />
                          <QuickPhasePill
                            active={t.phases.reviewed}
                            onClick={() => handleToggleTopicPhase(t.id, 'reviewed')}
                            title="Repasado"
                            emoji="🔁"
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {counts.total > 4 && nextTopics.length > 0 && (
                <p className="text-[11px] text-muted">
                  Mostrando los próximos temas por estudiar ·{' '}
                  <button
                    type="button"
                    onClick={() => setActiveTab('topics')}
                    className="font-medium text-accent-strong hover:underline"
                  >
                    ver los {counts.total} temas
                  </button>
                </p>
              )}
            </section>

            {/* Tarjeta Vistazo Rápido: Notas */}
            <section className="glass flex flex-col justify-between space-y-3.5 p-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StickyNote size={17} className="text-accent-strong" />
                    <h2 className="text-base font-semibold text-ink">Notas</h2>
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-strong">
                      {subjectNotesList.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTargetNoteId(null)
                      setActiveTab('notes')
                    }}
                    className="flex items-center gap-0.5 text-xs font-medium text-accent-strong hover:underline"
                  >
                    <span>Ver y editar</span>
                    <ChevronRight size={14} />
                  </button>
                </div>

                <form onSubmit={handleQuickNoteSubmit} className="flex gap-2">
                  <input
                    value={quickNoteText}
                    onChange={(e) => setQuickNoteText(e.target.value)}
                    placeholder="+ Apunte rápido y pulsa Intro…"
                    className="min-w-0 flex-1 rounded-xl border border-line bg-surface-strong px-3 py-1.5 text-xs text-ink outline-none focus:border-accent"
                  />
                  {quickNoteText.trim() && (
                    <button
                      type="submit"
                      className="rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-bg"
                    >
                      Guardar
                    </button>
                  )}
                </form>

                {subjectNotesList.length === 0 ? (
                  <p className="py-3 text-center text-xs text-muted">
                    Sin notas todavía. Escribe un apunte arriba o abre la pestaña Notas.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {subjectNotesList.slice(0, 3).map((n) => {
                      const { heading, preview } = getNoteDisplay(n)
                      return (
                        <li key={n.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setTargetNoteId(n.id)
                              setActiveTab('notes')
                            }}
                            className="w-full rounded-xl border border-line/70 bg-surface-strong/70 px-3 py-2 text-left transition hover:border-accent/60 hover:bg-surface-strong"
                          >
                            <div className="flex items-center gap-1.5">
                              {n.pinned && (
                                <Pin
                                  size={11}
                                  className="shrink-0 fill-current text-accent-strong"
                                />
                              )}
                              <span className="truncate text-xs font-semibold text-ink sm:text-sm">
                                {heading}
                              </span>
                            </div>
                            {preview && (
                              <p className="mt-0.5 truncate text-[11px] text-muted">{preview}</p>
                            )}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              {subjectNotesList.length > 3 && (
                <button
                  type="button"
                  onClick={() => {
                    setTargetNoteId(null)
                    setActiveTab('notes')
                  }}
                  className="text-left text-[11px] font-medium text-accent-strong hover:underline"
                >
                  +{subjectNotesList.length - 3} nota(s) más…
                </button>
              )}
            </section>
          </div>

          {/* 3. TARJETA VISUAL CONECTADA: Exámenes reales + Simulacros */}
          <section className="glass p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GraduationCap size={18} className="text-accent-strong" />
                <h2 className="text-base font-semibold text-ink">Exámenes y Simulacros</h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleQuickSimulacro}
                  title="Sumar 1 simulacro realizado hoy"
                  className="flex items-center gap-1 rounded-xl bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
                >
                  <Plus size={13} /> +1 Simulacro
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('practice')}
                  className="flex items-center gap-0.5 rounded-xl bg-surface-strong px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-accent-soft hover:text-accent-strong"
                >
                  <span>Gestionar</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>

            <div className="mt-3.5 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
              {/* Columna exámenes convocados */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted">Exámenes convocados (Agenda)</p>
                {examsList.length === 0 ? (
                  <div className="flex items-center justify-between rounded-xl border border-dashed border-line px-3.5 py-2.5 text-xs text-muted">
                    <span>Ningún examen programado para esta asignatura.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setExamFormOpen(true)
                        setActiveTab('practice')
                      }}
                      className="ml-2 shrink-0 font-semibold text-accent-strong hover:underline"
                    >
                      + Añadir fecha
                    </button>
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {examsList.slice(0, 3).map((ex) => {
                      const d = daysLeft(ex.date)
                      return (
                        <li
                          key={ex.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-line/70 bg-surface-strong/70 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <span
                              className={`font-semibold ${ex.done ? 'line-through text-muted' : 'text-ink'}`}
                            >
                              {ex.title}
                            </span>
                            {ex.date && (
                              <span className="ml-2 text-muted">
                                {formatFullDate(ex.date)}
                                {ex.time ? ` · ${ex.time}` : ''}
                              </span>
                            )}
                          </div>
                          {ex.grade !== undefined && ex.grade !== null ? (
                            <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-bg">
                              Nota: {fmtScore(ex.grade)}
                            </span>
                          ) : !ex.done && d !== null && d >= 0 ? (
                            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-strong">
                              {daysLabel(d)}
                            </span>
                          ) : null}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              {/* Columna resumen simulacros */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="flex flex-col items-center justify-center rounded-xl border border-line/70 bg-surface-strong/70 p-2.5 text-center">
                  <div className="flex items-center gap-1 text-accent-strong">
                    <CheckCircle2 size={14} />
                    <span className="text-lg font-bold tabular-nums">{pStats.count}</span>
                  </div>
                  <span className="text-[11px] text-muted">Simulacros</span>
                </div>
                <div className="flex flex-col items-center justify-center rounded-xl border border-line/70 bg-surface-strong/70 p-2.5 text-center">
                  <div className="flex items-center gap-1 text-accent-strong">
                    <TrendingUp size={14} />
                    <span className="text-lg font-bold tabular-nums">
                      {pStats.avg !== null ? `${pStats.avg}%` : '—'}
                    </span>
                  </div>
                  <span className="text-[11px] text-muted">Media</span>
                </div>
                <div className="flex flex-col items-center justify-center rounded-xl border border-line/70 bg-surface-strong/70 p-2.5 text-center">
                  <div className="flex items-center gap-1 text-accent-strong">
                    <Award size={14} />
                    <span className="text-lg font-bold tabular-nums">
                      {pStats.best !== null ? `${pStats.best}%` : '—'}
                    </span>
                  </div>
                  <span className="text-[11px] text-muted">Mejor</span>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ── SECCIONES INDIVIDUALES (sin cambiar cómo funcionan internamente) ── */}
      {activeTab === 'docs' && (
        <StudySpace
          subjectId={subject.id}
          initialDocId={targetDocId}
          onDocsChange={handleDocsChanged}
        />
      )}

      {activeTab === 'topics' && (
        <TopicChecklist
          subject={subject}
          onUpdateTopics={(newTopics) => updateSubject(subject.id, { topics: newTopics })}
        />
      )}

      {activeTab === 'notes' && (
        <SubjectNotes
          key={targetNoteId ?? 'all-notes'}
          subjectId={subject.id}
          initialOpenNoteId={targetNoteId}
          onOpenInNotes={
            onOpenNotes ? (noteId) => onOpenNotes({ noteId, subjectId: subject.id }) : undefined
          }
        />
      )}

      {activeTab === 'practice' && (
        <div className="space-y-5">
          {/* Exámenes reales vinculados con Agenda y Recordatorios */}
          <section className="glass space-y-3.5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-ink">Exámenes de {subject.name}</h2>
                <p className="text-xs text-muted">
                  Sincronizados automáticamente con la Agenda y el panel de Recordatorios.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExamFormOpen((o) => !o)}
                className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-bg transition hover:opacity-90"
              >
                <CalendarPlus size={14} />
                <span>{examFormOpen ? 'Cerrar' : 'Añadir examen'}</span>
              </button>
            </div>

            {examFormOpen && (
              <form
                onSubmit={handleAddSubjectExam}
                className="grid gap-2.5 rounded-xl border border-accent/40 bg-surface-strong p-3.5 sm:grid-cols-[1fr_140px_110px_auto]"
              >
                <input
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  placeholder={`Ej. Parcial 1 de ${subject.name}`}
                  autoFocus
                  className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink outline-none focus:border-accent"
                />
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  aria-label="Fecha del examen"
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"
                />
                <input
                  type="time"
                  value={examTime}
                  onChange={(e) => setExamTime(e.target.value)}
                  aria-label="Hora opcional"
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-bg transition hover:opacity-90"
                >
                  Guardar
                </button>
              </form>
            )}

            {examsList.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
                No hay exámenes programados todavía para esta asignatura.
              </p>
            ) : (
              <ul className="space-y-2">
                {examsList.map((ex) => {
                  const d = daysLeft(ex.date)
                  return (
                    <li
                      key={ex.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-line bg-surface-strong/65 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => updateReminder(ex.id, { done: !ex.done })}
                          title={ex.done ? 'Marcar como pendiente' : 'Marcar examen como realizado'}
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                            ex.done
                              ? 'border-accent bg-accent text-bg'
                              : 'border-line hover:border-accent'
                          }`}
                        >
                          {ex.done && <Check size={11} />}
                        </button>
                        <div className="min-w-0">
                          <p
                            className={`truncate text-sm font-semibold ${
                              ex.done ? 'text-muted line-through' : 'text-ink'
                            }`}
                          >
                            {ex.title}
                          </p>
                          <p className="text-[11px] text-muted">
                            {ex.date ? formatFullDate(ex.date) : 'Sin fecha'}
                            {ex.time ? ` · ${ex.time}` : ''}
                            {!ex.done && d !== null && d >= 0 ? ` · ${daysLabel(d)}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1 text-[11px] text-muted">
                          <span>Nota:</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="10"
                            placeholder="—"
                            value={ex.grade ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value
                              if (raw === '') {
                                updateReminder(ex.id, { grade: null })
                                return
                              }
                              const parsed = parseFloat(raw)
                              if (!isNaN(parsed)) {
                                updateReminder(ex.id, {
                                  grade: Math.min(10, Math.max(0, parsed)),
                                  done: true
                                })
                              }
                            }}
                            className="w-14 rounded-lg border border-line bg-surface px-2 py-1 text-center text-xs font-semibold text-ink outline-none focus:border-accent"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => deleteReminder(ex.id)}
                          title="Eliminar examen"
                          className="rounded-lg p-1 text-muted transition hover:text-red-400"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <PracticeTracker
            practice={subject.practice}
            onUpdatePractice={(newList) => updateSubject(subject.id, { practice: newList })}
          />
        </div>
      )}
    </div>
  )
}

function SectionNavCard({
  active,
  onClick,
  icon,
  label,
  sublabel,
  badge,
  accentColor
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
  sublabel: string
  badge?: number
  accentColor: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      style={active ? { borderColor: accentColor } : undefined}
      className={`flex items-center gap-2.5 rounded-2xl border p-3 text-left transition ${
        active
          ? 'bg-surface-strong shadow-sm border-2'
          : 'border-line/70 bg-surface/75 hover:bg-surface-strong'
      }`}
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
          active ? 'text-gray-900' : 'bg-accent-soft text-accent-strong'
        }`}
        style={active ? { backgroundColor: accentColor } : undefined}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-1">
          <span className="truncate text-xs font-bold text-ink sm:text-sm">{label}</span>
          {badge !== undefined && badge > 0 && (
            <span className="rounded-full bg-accent-soft px-1.5 py-0.2 text-[10px] font-bold text-accent-strong">
              {badge}
            </span>
          )}
        </span>
        <span className="block truncate text-[10px] text-muted">{sublabel}</span>
      </span>
    </button>
  )
}

function QuickPhasePill({
  active,
  onClick,
  title,
  emoji
}: {
  active: boolean
  onClick: () => void
  title: string
  emoji: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${title} (${active ? 'completado' : 'marcar'})`}
      aria-pressed={active}
      className={`flex h-7 w-7 items-center justify-center rounded-lg border text-xs transition ${
        active
          ? 'border-accent bg-accent-soft shadow-2xs'
          : 'border-line/70 bg-surface opacity-45 hover:opacity-100'
      }`}
    >
      {emoji}
    </button>
  )
}
