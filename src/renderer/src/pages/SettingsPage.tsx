import { ImagePlus, Moon, Sun, X } from 'lucide-react'
import { useSettings } from '../context/SettingsContext'
import ShortcutsList from '../components/layout/ShortcutsList'
import { PALETTES } from '../lib/palettes'
import { THEMES, getThemeImage } from '../lib/themes'
import type { Settings } from '../../../shared/types'

const LAYOUTS: { id: Settings['layout']; label: string; desc: string }[] = [
  { id: 'default', label: 'Completo', desc: 'Menú lateral con texto' },
  { id: 'compact', label: 'Compacto', desc: 'Solo iconos' },
  { id: 'focus', label: 'Concentración', desc: 'Sin menú ni widgets' }
]

const MAX_WALLPAPER = 4 * 1024 * 1024

export default function SettingsPage(): React.JSX.Element {
  const { settings, update, toggleTheme } = useSettings()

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
            maxLength={30}
            placeholder="Tu nombre"
            className="flex-1 rounded-xl border border-line bg-surface px-4 py-2 text-sm outline-none focus:border-accent"
          />
          <button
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
              onClick={() =>
                update({ themeId: t.id, theme: t.mode, wallpaper: null, wallpaperId: null })
              }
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
          onClick={toggleTheme}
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
              title={p.label}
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
          <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-bg">
            <ImagePlus size={16} /> Elegir imagen
            <input type="file" accept="image/*" hidden onChange={pickWallpaper} />
          </label>
          {(settings.wallpaper || settings.wallpaperId) && (
            <button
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
            return (
              <button
                key={t.id}
                title={t.label}
                onClick={() => update({ wallpaper: null, wallpaperId: t.id })}
                className={`relative aspect-video overflow-hidden rounded-xl border bg-cover bg-center transition hover:scale-105 ${
                  active ? 'border-accent ring-2 ring-accent' : 'border-line'
                }`}
                style={{ backgroundImage: `url("${getThemeImage(t.id)}")` }}
              >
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

      <Card title="Alertas de examen">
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
      </Card>

      <Card title="Atajos de teclado">
        <ShortcutsList />
      </Card>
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
