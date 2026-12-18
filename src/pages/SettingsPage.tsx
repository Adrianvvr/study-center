import { useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Cloud,
  CloudOff,
  Download,
  FolderOpen,
  HardDrive,
  ImagePlus,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { useSync } from '../context/SyncContext'
import {
  useAgenda,
  useDataActions,
  useNotes,
  useReminders,
  useSessions,
  useSubjects
} from '../context/DataContext'
import { useDialogA11y } from '../hooks/useDialogA11y'
import { useConfirm } from '../components/ui/ConfirmProvider'
import ShortcutsList from '../components/layout/ShortcutsList'
import { PALETTES } from '../lib/palettes'
import { THEMES, getThemeImage, getThemeThumb } from '../lib/themes'
import { localDateStr } from '../lib/dates'
import { platformAdapter } from '../services/platformAdapter'
import { listAllDocs, loadAnnotations, restoreDocsMeta, saveAnnotations } from '../lib/pdfStore'
import type {
  AgendaData,
  Note,
  PdfAnnotations,
  PdfDocMeta,
  Reminder,
  Settings,
  StudySession,
  Subject
} from '../shared/types'

const LAYOUTS: { id: Settings['layout']; label: string; desc: string }[] = [
  { id: 'default', label: 'Completo', desc: 'Menú lateral con texto' },
  { id: 'compact', label: 'Compacto', desc: 'Solo iconos' },
  { id: 'focus', label: 'Concentración', desc: 'Sin menú ni widgets' }
]

const VEILS: { id: NonNullable<Settings['wallpaperVeil']>; label: string }[] = [
  { id: 'clear', label: 'Nítido' },
  { id: 'balanced', label: 'Equilibrado' },
  { id: 'strong', label: 'Lectura' }
]

const MAX_WALLPAPER = 4 * 1024 * 1024
const THEMES_WITH_IMAGE = THEMES.filter((t) => getThemeImage(t.id))

export default function SettingsPage(): React.JSX.Element {
  const { user, signOut, updateDisplayName, isCloudConfigured } = useAuth()
  const { status: syncStatus, lastSyncedAt, pendingChanges, errorMessage, syncNow } = useSync()
  const { settings, update, toggleTheme, replaceSettings } = useSettings()
  const [nameFeedback, setNameFeedback] = useState<string | null>(null)
  const subjects = useSubjects()
  const notes = useNotes()
  const reminders = useReminders()
  const sessions = useSessions()
  const agenda = useAgenda()
  const { resetForNewCourse, restoreBackupData } = useDataActions()
  const askConfirm = useConfirm()
  const [dangerModalOpen, setDangerModalOpen] = useState(false)
  const [confirmStep, setConfirmStep] = useState<1 | 2>(1)
  const [deleteSubjectNotes, setDeleteSubjectNotes] = useState(true)
  const [deleteReminders, setDeleteReminders] = useState(true)
  const [resetHistoryAndAgenda, setResetHistoryAndAgenda] = useState(false)
  const [confirmWord, setConfirmWord] = useState('')
  const [doneBanner, setDoneBanner] = useState(false)
  const [backupNotice, setBackupNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  )
  const dangerModalRef = useRef<HTMLDivElement>(null)
  const backupInputRef = useRef<HTMLInputElement>(null)

  const showBackupNotice = (kind: 'ok' | 'err', text: string): void => {
    setBackupNotice({ kind, text })
    setTimeout(() => setBackupNotice(null), 5000)
  }

  const exportBackup = async (): Promise<void> => {
    try {
      const pdfDocs = await listAllDocs().catch(() => [] as PdfDocMeta[])
      const pdfAnnotations: Record<string, PdfAnnotations> = {}
      for (const d of pdfDocs) {
        try {
          const ann = await loadAnnotations(d.id)
          if (ann && Object.keys(ann).length > 0) pdfAnnotations[d.id] = ann
        } catch {
          /* ignore */
        }
      }
      const payload = {
        app: 'Study Center',
        version: 1,
        exportedAt: new Date().toISOString(),
        settings,
        subjects,
        notes,
        reminders,
        sessions,
        agenda,
        pdfDocs,
        pdfAnnotations
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `study-center-copia-${localDateStr()}.json`
      a.click()
      URL.revokeObjectURL(url)
      showBackupNotice('ok', 'Copia de seguridad exportada correctamente.')
    } catch {
      showBackupNotice('err', 'No se pudo generar la copia de seguridad.')
    }
  }

  const importBackup = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const raw = await file.text()
      const parsed = JSON.parse(raw) as {
        app?: string
        settings?: Settings
        subjects?: Subject[]
        notes?: Note[]
        reminders?: Reminder[]
        sessions?: StudySession[]
        agenda?: AgendaData
        pdfDocs?: PdfDocMeta[]
        pdfAnnotations?: Record<string, PdfAnnotations>
      }
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        (!Array.isArray(parsed.subjects) && !Array.isArray(parsed.notes))
      ) {
        showBackupNotice('err', 'El archivo elegido no es una copia de seguridad válida.')
        return
      }
      const subjCount = parsed.subjects?.length ?? 0
      const noteCount = parsed.notes?.length ?? 0
      const remCount = parsed.reminders?.length ?? 0
      const ok = await askConfirm({
        title: '¿Restaurar esta copia de seguridad?',
        description: `Contiene ${subjCount} asignaturas, ${noteCount} notas y ${remCount} recordatorios.\nReemplazará tus datos actuales.`,
        confirmLabel: 'Restaurar copia',
        tone: 'accent'
      })
      if (!ok) {
        return
      }
      if (parsed.settings && typeof parsed.settings === 'object') {
        replaceSettings(parsed.settings)
      }
      restoreBackupData({
        subjects: parsed.subjects,
        notes: parsed.notes,
        reminders: parsed.reminders,
        sessions: parsed.sessions,
        agenda: parsed.agenda
      })
      if (Array.isArray(parsed.pdfDocs) && parsed.pdfDocs.length > 0) {
        await restoreDocsMeta(parsed.pdfDocs).catch(() => {})
      }
      if (parsed.pdfAnnotations && typeof parsed.pdfAnnotations === 'object') {
        for (const [docId, ann] of Object.entries(parsed.pdfAnnotations)) {
          await saveAnnotations(docId, ann).catch(() => {})
        }
      }
      showBackupNotice('ok', '¡Copia de seguridad restaurada con éxito!')
    } catch {
      showBackupNotice('err', 'No se pudo leer el archivo de copia de seguridad.')
    }
  }

  const openDataFolder = async (): Promise<void> => {
    try {
      if (platformAdapter.store.canOpenFolder()) {
        await platformAdapter.store.openFolder()
      } else {
        const dir = await platformAdapter.store.path()
        showBackupNotice('ok', `Ruta de datos: ${dir}`)
      }
    } catch {
      const dir = await platformAdapter.store.path().catch(() => '')
      if (dir) showBackupNotice('ok', `Ruta de datos: ${dir}`)
    }
  }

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
      <div className="on-wallpaper px-3 py-2">
        <h1 className="text-2xl font-semibold">Ajustes</h1>
      </div>

      <Card title="Cuenta y sincronización">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-base font-bold text-bg shadow-xs">
              {(user?.displayName || settings.userName || 'E').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">
                {user?.displayName || settings.userName || 'Estudiante'}
              </p>
              <p className="truncate text-xs text-muted">{user?.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isCloudConfigured && (
              <button
                type="button"
                onClick={() => void syncNow()}
                disabled={syncStatus === 'syncing'}
                className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition hover:border-accent disabled:opacity-50"
              >
                <RefreshCw size={13} className={syncStatus === 'syncing' ? 'animate-spin' : ''} />
                <span>{syncStatus === 'syncing' ? 'Sincronizando…' : 'Sincronizar ahora'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="flex items-center gap-1.5 rounded-xl bg-accent-soft px-3.5 py-1.5 text-xs font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
            >
              <LogOut size={13} /> Cerrar sesión
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <input
            key={user?.displayName ?? settings.userName}
            defaultValue={user?.displayName ?? settings.userName ?? ''}
            onBlur={(e) => {
              const clean = e.target.value.trim()
              if (!clean || clean === user?.displayName) return
              void updateDisplayName(clean).then((res) => {
                if (res.ok) {
                  update({ userName: clean })
                  setNameFeedback('Nombre actualizado')
                  setTimeout(() => setNameFeedback(null), 2500)
                }
              })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            maxLength={35}
            placeholder="Tu nombre"
            aria-label="Tu nombre"
            className="min-w-48 flex-1 rounded-xl border border-line bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
          />
          {nameFeedback && (
            <span role="status" className="text-xs font-medium text-accent-strong">
              ✓ {nameFeedback}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/70 bg-surface-strong/60 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            {syncStatus === 'local-preview' ? (
              <>
                <HardDrive size={15} className="shrink-0 text-accent-strong" />
                <span className="text-muted">
                  <strong className="text-ink">Modo local pre-producción:</strong> tus datos se
                  guardan aislados por cuenta en este equipo hasta que configures Supabase en{' '}
                  <code className="rounded bg-surface px-1 py-0.5">.env</code>.
                </span>
              </>
            ) : syncStatus === 'offline' ? (
              <>
                <CloudOff size={15} className="shrink-0 text-amber-400" />
                <span className="text-muted">
                  Sin conexión ·{' '}
                  {pendingChanges > 0
                    ? `${pendingChanges} cambio(s) en cola`
                    : 'se sincronizará al volver internet'}
                </span>
              </>
            ) : syncStatus === 'error' ? (
              <>
                <CloudOff size={15} className="shrink-0 text-red-400" />
                <span className="text-red-400">
                  Error de sincronización{errorMessage ? `: ${errorMessage}` : ''}
                </span>
              </>
            ) : (
              <>
                <Cloud size={15} className="shrink-0 text-accent-strong" />
                <span className="text-muted">
                  <strong className="text-ink">
                    {syncStatus === 'syncing' ? 'Sincronizando…' : 'Sincronizado en la nube'}
                  </strong>
                  {lastSyncedAt &&
                    ` · Última vez ${new Date(lastSyncedAt).toLocaleTimeString('es-ES', {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}`}
                </span>
              </>
            )}
          </div>
        </div>
      </Card>

      <Card title="Apariencia y modo">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              title={settings.theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="flex items-center gap-2 rounded-xl bg-accent-soft px-4 py-2 text-sm font-medium text-accent-strong transition hover:bg-accent hover:text-bg"
            >
              {settings.theme === 'dark' ? <Moon size={16} /> : <Sun size={16} />}
              {settings.theme === 'dark' ? 'Modo oscuro' : 'Modo claro'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-muted">Tamaño de texto:</span>
              <div
                role="group"
                aria-label="Tamaño de texto"
                className="flex rounded-xl border border-line bg-surface p-0.5"
              >
                {(
                  [
                    { id: 'normal', label: 'Normal' },
                    { id: 'large', label: 'Grande' }
                  ] as const
                ).map((f) => {
                  const active = (settings.fontScale ?? 'normal') === f.id
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => update({ fontScale: f.id })}
                      className={`rounded-lg px-2.5 py-1 font-medium transition ${
                        active ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
                      }`}
                    >
                      {f.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-muted">Velo del fondo:</span>
              <div
                role="group"
                aria-label="Velo del fondo"
                className="flex rounded-xl border border-line bg-surface p-0.5"
              >
                {VEILS.map((v) => {
                  const active = (settings.wallpaperVeil ?? 'balanced') === v.id
                  return (
                    <button
                      key={v.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => update({ wallpaperVeil: v.id })}
                      className={`rounded-lg px-2.5 py-1 font-medium transition ${
                        active ? 'bg-accent text-bg' : 'text-muted hover:text-ink'
                      }`}
                    >
                      {v.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </Card>

      <Card title="Temas completos (color + fondo)">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {THEMES.map((t) => {
            const img = getThemeThumb(t.id)
            const active = settings.themeId === t.id
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  update({ themeId: t.id, theme: t.mode, wallpaper: null, wallpaperId: null })
                }
                className={`group overflow-hidden rounded-xl border text-left transition hover:scale-[1.02] ${
                  active ? 'border-accent ring-2 ring-accent' : 'border-line'
                }`}
              >
                <div
                  className="relative h-16 overflow-hidden"
                  style={{ background: `linear-gradient(135deg, ${t.swatch[0]}, ${t.swatch[1]})` }}
                >
                  {img && (
                    <img
                      src={img}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover opacity-90 transition group-hover:scale-105"
                    />
                  )}
                  <span
                    className="absolute right-1.5 bottom-1.5 h-3 w-3 rounded-full border border-white/70 shadow-xs"
                    style={{ backgroundColor: t.swatch[1] }}
                  />
                </div>
                <p className="flex items-center justify-between px-3 py-2 text-sm font-medium">
                  <span>
                    {t.emoji} {t.label}
                  </span>
                  <span className="text-[10px] text-muted">
                    {t.mode === 'light' ? 'Claro' : 'Oscuro'}
                  </span>
                </p>
              </button>
            )
          })}
        </div>
        {settings.themeId && (
          <button
            type="button"
            onClick={() => update({ themeId: null })}
            className="text-xs font-medium text-accent-strong hover:underline"
          >
            Quitar tema (usar paleta simple)
          </button>
        )}
        <p className="text-xs text-muted">
          Cada tema combina color y fondo. Puedes cambiar entre modo claro/oscuro o elegir otro
          fondo abajo sin perder el color del tema.
        </p>
      </Card>

      <Card title="Paletas de color (sin tema)">
        <div className="flex flex-wrap gap-2.5">
          {PALETTES.map((p) => {
            const active = !settings.themeId && settings.palette === p.id
            return (
              <button
                key={p.id}
                type="button"
                title={p.label}
                aria-label={`Paleta ${p.label}`}
                aria-pressed={active}
                onClick={() => update({ palette: p.id, themeId: null })}
                className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition hover:scale-[1.03] ${
                  active
                    ? 'border-accent bg-accent-soft text-accent-strong ring-2 ring-accent/40'
                    : 'border-line bg-surface text-ink'
                }`}
              >
                <span className="h-4 w-4 rounded-full" style={{ background: p.swatch }} />
                <span>{p.label}</span>
              </button>
            )
          })}
        </div>
      </Card>

      <Card title="Disposición">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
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
        <div className="flex flex-wrap items-center gap-3">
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
              <X size={14} />{' '}
              {settings.themeId ? 'Volver al fondo del tema' : 'Quitar fondo personalizado'}
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
          {THEMES_WITH_IMAGE.map((t) => {
            const active = !settings.wallpaper && settings.wallpaperId === t.id
            const imgSrc = getThemeThumb(t.id)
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
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-2 py-0.5 text-xs text-white">
                  {t.emoji} {t.label}
                </span>
              </button>
            )
          })}
        </div>
        <p className="text-xs text-muted">
          Elige una foto de la galería o sube la tuya. Si usas una paleta simple, puedes combinarla
          con cualquier fondo.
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

      <Card title="Copia de seguridad y datos">
        <p className="text-xs leading-relaxed text-muted">
          Guarda una copia completa de tus asignaturas, temario, notas, agenda, historial Pomodoro y
          anotaciones de PDFs en un único archivo para llevarla a otro equipo o tener un respaldo.
        </p>
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => void exportBackup()}
            className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-bg transition hover:opacity-90"
          >
            <Download size={15} /> Exportar copia (.json)
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="flex items-center gap-2 rounded-xl bg-accent-soft px-4 py-2 text-xs font-semibold text-accent-strong transition hover:bg-accent hover:text-bg"
          >
            <Upload size={15} /> Importar copia…
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => void importBackup(e)}
          />
          {platformAdapter.store.canOpenFolder() && (
            <button
              type="button"
              onClick={() => void openDataFolder()}
              title="Abrir la carpeta local donde Study Center guarda tus archivos"
              className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-muted transition hover:text-ink"
            >
              <FolderOpen size={15} /> Carpeta de datos
            </button>
          )}
        </div>
        {backupNotice && (
          <p
            role="status"
            className={`text-xs font-medium ${
              backupNotice.kind === 'ok' ? 'text-accent-strong' : 'text-red-400'
            }`}
          >
            {backupNotice.text}
          </p>
        )}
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))] backdrop-blur-xs"
        >
          <div
            ref={dangerModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="danger-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="glass max-h-full w-full max-w-md space-y-4 overflow-y-auto border border-red-500/50 bg-surface-strong p-5 shadow-2xl"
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

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setConfirmStep(1)}
                    className="whitespace-nowrap rounded-xl bg-surface px-3.5 py-2 text-xs font-medium text-muted hover:text-ink"
                  >
                    ← Volver
                  </button>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setDangerModalOpen(false)}
                      className="whitespace-nowrap rounded-xl bg-surface px-3.5 py-2 text-xs font-medium text-muted hover:text-ink"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={!confirmWordOk}
                      title={confirmWordOk ? undefined : 'Escribe NUEVO CURSO para habilitarlo'}
                      onClick={executeResetCourse}
                      className="flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-red-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-red-600 disabled:opacity-35"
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
