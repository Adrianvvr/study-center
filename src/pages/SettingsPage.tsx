import { useRef, useState } from 'react'
import { AlertTriangle, Check, ImagePlus, Moon, Sun, Trash2, X } from 'lucide-react'
import { useSettings } from '../context/SettingsContext'
import { useData } from '../context/DataContext'
import { useDialogA11y } from '../hooks/useDialogA11y'
import ShortcutsList from '../components/layout/ShortcutsList'
import { PALETTES } from '../lib/palettes'
import { THEMES, getThemeImage } from '../lib/themes'
import type { Settings } from '../shared/types'

const LAYOUTS: { id: Settings['layout']; label: string; desc: string }[] = [
  { id: 'default', label: 'Completo', desc: 'Menú lateral con texto' },
  { id: 'compact', label: 'Compacto', desc: 'Solo iconos' },
  { id: 'focus', label: 'Concentración', desc: 'Sin menú ni widgets' }
]

const MAX_WALLPAPER = 4 * 1024 * 1024

export default function SettingsPage(): React.JSX.Element {
  const { settings, update, toggleTheme } = useSettings()
  const { subjects, notes, reminders, resetForNewCourse } = useData()
  const [dangerModalOpen, setDangerModalOpen] = useState(false)
  const [confirmStep, setConfirmStep] = useState<1 | 2>(1)
  const [deleteSubjectNotes, setDeleteSubjectNotes] = useState(true)
  const [deleteReminders, setDeleteReminders] = useState(true)
  const [resetHistoryAndAgenda, setResetHistoryAndAgenda] = useState(false)
  const [confirmWord, setConfirmWord] = useState('')
  const [doneBanner, setDoneBanner] = useState(false)
  const dangerModalRef = useRef<HTMLDivElement>(null)

  const openDangerModal = (): void => {
    setConfirmStep(1)
    setConfirmWord('')
    setDangerModalOpen(true)
  }

  useDialogA11y(dangerModalOpen, () => setDangerModalOpen(false), dangerModalRef)

  const confirmWordOk = confirmWord.trim().toUpperCase() === 'NUEVO CURSO'

  const executeResetCourse = (): void => {
    resetForNewCourse({
      deleteSubjectNotes,
      deleteReminders,
      resetHistoryAndAgenda
    })
    setDangerModalOpen(false)
    setConfirmWord('')
    setDoneBanner(true)
    setTimeout(() => setDoneBanner(false), 4000)
  }

  const pickWallpaper = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_WALLPAPER) {
      alert('La imagen supera 4 MB. Elige una más ligera.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => update({ wallpaper: reader.result as string })
    reader.readAsDataURL(file)
  }

  return (
    <div className="space-y-5 pb-16">
      <h1 className="text-2xl font-semibold">Ajustes</h1>

      <Card title="Perfil">
        <div className="flex items-center gap-3">
          <input
            key={settings.userName}
            defaultValue={settings.userName ?? ''}
            onBlur={(e) => e.target.value.trim() && update({ userName: e.target.value.trim() })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            maxLength={30}
            placeholder="Tu nombre"
            aria-label="Tu nombre"
            className="flex-1 rounded-xl border border-line bg-surface px-4 py-2 text-sm outline-none focus:border-accent"
          />
          <button
            type="button"
            onClick={() => update({ userName: '' })}
            className="rounded-xl bg-accent-soft px-4 py-2 text-sm text-accent-strong"
          >
            Cerrar sesión
          </button>
        </div>
      </Card>

      <Card title="Temas">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={settings.themeId === t.id}
              onClick={() => update({ themeId: t.id, wallpaper: null, wallpaperId: null })}
              className={`overflow-hidden rounded-xl border text-left transition hover:scale-[1.03] ${
                settings.themeId === t.id ? 'border-accent ring-2 ring-accent' : 'border-line'
              }`}
            >
              <div
                className="h-14"
                style={{ background: `linear-gradient(135deg, ${t.swatch[0]}, ${t.swatch[1]})` }}
              />
              <p className="px-3 py-2 text-sm font-medium">
                {t.emoji} {t.label}
              </p>
            </button>
          ))}
        </div>
        {settings.themeId && (
          <button
            type="button"
            onClick={() => update({ themeId: null })}
            className="text-sm text-muted hover:text-ink"
          >
            Quitar tema (usar paleta)
          </button>
        )}
        <p className="text-xs text-muted">
          Cada tema trae su propio fondo. Abajo, en &quot;Fondo de pantalla&quot;, puedes cambiarlo
          sin perder los colores del tema.
        </p>
      </Card>

      <Card title="Tema">
        <button
          type="button"
          onClick={toggleTheme}
          title={settings.theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          className="flex items-center gap-2 rounded-xl bg-accent-soft px-4 py-2 text-sm text-accent-strong"
        >
          {settings.theme === 'dark' ? <Moon size={16} /> : <Sun size={16} />}
          {settings.theme === 'dark' ? 'Oscuro' : 'Claro'}
        </button>
      </Card>

      <Card title="Paleta">
        <div className="flex gap-3">
          {PALETTES.map((p) => (
            <button
              key={p.id}
              type="button"
              title={p.label}
              aria-label={`Paleta ${p.label}`}
              aria-pressed={settings.palette === p.id}
              onClick={() => update({ palette: p.id, themeId: null })}
              style={{ background: p.swatch }}
              className={`h-9 w-9 rounded-full transition hover:scale-110 ${
                settings.palette === p.id
                  ? 'ring-2 ring-accent-strong ring-offset-2 ring-offset-transparent'
                  : ''
              }`}
            />
          ))}
        </div>
      </Card>

      <Card title="Disposición">
        <div className="grid grid-cols-3 gap-3">
          {LAYOUTS.map((l) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={settings.layout === l.id}
              onClick={() => update({ layout: l.id })}
              className={`rounded-xl border p-3 text-left transition ${
                settings.layout === l.id ? 'border-accent bg-accent-soft' : 'border-line'
              }`}
            >
              <p className="text-sm font-medium">{l.label}</p>
              <p className="text-xs text-muted">{l.desc}</p>
            </button>
          ))}
        </div>
      </Card>

      <Card title="Fondo de pantalla">
        <div className="flex items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-bg focus-within:ring-2 focus-within:ring-accent-strong focus-within:ring-offset-2 focus-within:ring-offset-transparent">
            <ImagePlus size={16} /> Elegir imagen
            {/* sr-only en vez de hidden: así el selector sigue siendo accesible con teclado */}
            <input type="file" accept="image/*" className="sr-only" onChange={pickWallpaper} />
          </label>
          {(settings.wallpaper || settings.wallpaperId) && (
            <button
              type="button"
              onClick={() => update({ wallpaper: null, wallpaperId: null })}
              className="flex items-center gap-1 text-sm text-muted hover:text-ink"
            >
              <X size={14} /> Volver al fondo del tema
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {THEMES.filter((t) => getThemeImage(t.id)).map((t) => {
            const active = !settings.wallpaper && settings.wallpaperId === t.id
            const imgSrc = getThemeImage(t.id)
            return (
              <button
                key={t.id}
                type="button"
                title={t.label}
                aria-pressed={active}
                onClick={() => update({ wallpaper: null, wallpaperId: t.id })}
                className={`relative aspect-video overflow-hidden rounded-xl border transition hover:scale-105 ${
                  active ? 'border-accent ring-2 ring-accent' : 'border-line'
                }`}
              >
                {imgSrc && (
                  <img
                    src={imgSrc}
                    alt={t.label}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                )}
                <span className="absolute inset-x-0 bottom-0 bg-black/50 px-2 py-0.5 text-xs text-white">
                  {t.emoji} {t.label}
                </span>
              </button>
            )
          })}
        </div>
        <p className="text-xs text-muted">
          Elige una foto, sube la tuya, o quita el tema y deja solo tu fondo con la paleta normal.
        </p>
      </Card>

      <Card title="Alertas y notificaciones">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.examAlerts?.enabled ?? true}
            onChange={(e) =>
              update({
                examAlerts: {
                  days: settings.examAlerts?.days ?? 3,
                  enabled: e.target.checked
                }
              })
            }
          />
          Notificarme cuando se acerque un examen
        </label>
        <label className="flex items-center gap-2 text-sm">
          Avisar con
          <select
            value={settings.examAlerts?.days ?? 3}
            disabled={!(settings.examAlerts?.enabled ?? true)}
            onChange={(e) =>
              update({
                examAlerts: {
                  enabled: settings.examAlerts?.enabled ?? true,
                  days: Number(e.target.value)
                }
              })
            }
            className="rounded-xl border border-line bg-surface px-3 py-1 text-sm outline-none focus:border-accent"
          >
            {[1, 2, 3, 5, 7].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          día(s) de antelación
        </label>
        <label className="flex items-center gap-2 border-t border-line/50 pt-2.5 text-sm">
          <input
            type="checkbox"
            checked={settings.reminderAlerts ?? true}
            onChange={(e) => update({ reminderAlerts: e.target.checked })}
          />
          Notificarme el mismo día de cada entrega o recordatorio
        </label>
      </Card>

      <Card title="Atajos de teclado">
        <ShortcutsList />
      </Card>

      {/* Zona de peligro: Limpiar asignaturas para empezar un nuevo curso */}
      <section className="glass space-y-3 border border-red-500/40 bg-red-500/5 p-5">
        <div className="flex items-center gap-2 text-red-400">
          <AlertTriangle size={18} />
          <h2 className="text-sm font-bold tracking-wide uppercase">
            Zona de peligro · Nuevo curso
          </h2>
        </div>

        <p className="text-xs leading-relaxed text-muted">
          Si vas a empezar un nuevo curso o cuatrimestre, desde aquí puedes vaciar de golpe todas
          las asignaturas actuales ({subjects.length}), su temario, simulacros y documentos PDF
          asociados para empezar desde cero.
        </p>

        {doneBanner && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300"
          >
            <Check size={15} /> ¡Curso reiniciado! Tus asignaturas se han limpiado correctamente.
          </div>
        )}

        <div className="pt-1">
          <button
            type="button"
            onClick={openDangerModal}
            disabled={subjects.length === 0 && notes.length === 0 && reminders.length === 0}
            title={
              subjects.length === 0 && notes.length === 0 && reminders.length === 0
                ? 'No hay asignaturas, notas ni recordatorios que limpiar'
                : undefined
            }
            className="flex items-center gap-2 rounded-xl bg-red-500 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-red-600 disabled:opacity-40"
          >
            <Trash2 size={15} />
            <span>Limpiar asignaturas para curso nuevo…</span>
          </button>
        </div>
      </section>

      {/* Modal de doble confirmación para limpiar el curso */}
      {dangerModalOpen && (
        <div
          onClick={() => setDangerModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div
            ref={dangerModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="danger-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="glass w-full max-w-md space-y-4 border border-red-500/50 bg-surface-strong p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 text-red-400">
                <AlertTriangle size={20} className="shrink-0" />
                <h3 id="danger-modal-title" className="text-base font-bold text-ink">
                  {confirmStep === 1
                    ? '¿Limpiar asignaturas para el nuevo curso?'
                    : 'Confirmación definitiva'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDangerModalOpen(false)}
                aria-label="Cerrar"
                className="rounded-lg p-1 text-muted hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>

            {confirmStep === 1 ? (
              <>
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs leading-relaxed text-ink">
                  Se eliminarán permanentemente las <strong>{subjects.length} asignaturas</strong>{' '}
                  actuales junto con todos sus temas, fases de estudio, simulacros y los
                  PDFs/anotaciones vinculados en la aplicación (tus archivos PDF originales en el
                  ordenador no se borrarán).
                </div>

                <div className="space-y-2.5 text-xs">
                  <p className="font-semibold text-muted">
                    Elige qué hacer con el resto de datos del curso:
                  </p>

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-surface p-2.5">
                    <input
                      type="checkbox"
                      checked={deleteSubjectNotes}
                      onChange={(e) => setDeleteSubjectNotes(e.target.checked)}
                      className="mt-0.5 accent-red-500"
                    />
                    <span>
                      <strong className="block text-ink">
                        Eliminar las notas vinculadas a asignaturas (
                        {notes.filter((n) => n.subjectId).length})
                      </strong>
                      <span className="text-[11px] text-muted">
                        Si lo desmarcas, las notas se conservarán como «Sin asignatura».
                      </span>
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-surface p-2.5">
                    <input
                      type="checkbox"
                      checked={deleteReminders}
                      onChange={(e) => setDeleteReminders(e.target.checked)}
                      className="mt-0.5 accent-red-500"
                    />
                    <span>
                      <strong className="block text-ink">
                        Limpiar también exámenes y recordatorios ({reminders.length})
                      </strong>
                      <span className="text-[11px] text-muted">
                        Recomendado al empezar curso nuevo para dejar la Agenda y Recordatorios
                        limpios.
                      </span>
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-surface p-2.5">
                    <input
                      type="checkbox"
                      checked={resetHistoryAndAgenda}
                      onChange={(e) => setResetHistoryAndAgenda(e.target.checked)}
                      className="mt-0.5 accent-red-500"
                    />
                    <span>
                      <strong className="block text-ink">
                        Reiniciar notas de la Agenda e historial de horas Pomodoro
                      </strong>
                      <span className="text-[11px] text-muted">
                        Opcional si quieres estrenar estadísticas y agenda totalmente en blanco.
                      </span>
                    </span>
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    data-autofocus
                    onClick={() => setDangerModalOpen(false)}
                    className="rounded-xl bg-surface px-4 py-2 text-xs font-medium text-muted hover:text-ink"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmStep(2)}
                    className="rounded-xl bg-red-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-600"
                  >
                    Continuar →
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs leading-relaxed text-muted">
                  Esta acción <strong>no se puede deshacer</strong>. Para confirmar que deseas
                  vaciar las asignaturas y comenzar un curso nuevo, escribe{' '}
                  <strong className="text-red-400 select-all">NUEVO CURSO</strong> abajo:
                </p>

                <input
                  autoFocus
                  value={confirmWord}
                  onChange={(e) => setConfirmWord(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && confirmWordOk) executeResetCourse()
                  }}
                  placeholder="Escribe NUEVO CURSO"
                  aria-label="Escribe NUEVO CURSO para confirmar"
                  className="w-full rounded-xl border border-red-500/50 bg-surface px-3.5 py-2 text-sm font-semibold text-ink outline-none focus:border-red-500"
                />

                <div className="flex justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setConfirmStep(1)}
                    className="rounded-xl bg-surface px-3.5 py-2 text-xs font-medium text-muted hover:text-ink"
                  >
                    ← Volver
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setDangerModalOpen(false)}
                      className="rounded-xl bg-surface px-3.5 py-2 text-xs font-medium text-muted hover:text-ink"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={!confirmWordOk}
                      title={confirmWordOk ? undefined : 'Escribe NUEVO CURSO para habilitarlo'}
                      onClick={executeResetCourse}
                      className="flex items-center gap-1.5 rounded-xl bg-red-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-red-600 disabled:opacity-35"
                    >
                      <Trash2 size={14} /> Vaciar para nuevo curso
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function Card({
  title,
  children
}: {
  title: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="glass space-y-3 p-5">
      <h2 className="text-sm font-semibold text-muted">{title}</h2>
      {children}
    </section>
  )
}
