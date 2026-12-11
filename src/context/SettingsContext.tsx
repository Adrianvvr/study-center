import { createContext, useCallback, useContext, useEffect, useMemo } from 'react'
import type { ReactNode } from 'react'
import { DEFAULT_SETTINGS, type Settings } from '../shared/types'
import { usePersistedState } from '../hooks/usePersistedState'
import { getPalette } from '../lib/palettes'
import { getTheme, getThemeBackground } from '../lib/themes'

interface SettingsCtx {
  settings: Settings
  ready: boolean
  update: (patch: Partial<Omit<Settings, 'pomodoro' | 'audio'>>) => void
  updatePomodoro: (patch: Partial<Settings['pomodoro']>) => void
  updateAudio: (patch: Partial<Settings['audio']>) => void
  toggleTheme: () => void
  replaceSettings: (next: Settings) => void
}

const Ctx = createContext<SettingsCtx | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const { value: settings, setValue, ready } = usePersistedState('settings', DEFAULT_SETTINGS)

  // Aplica tema, paleta y fondo al documento
  useEffect(() => {
    const root = document.documentElement
    const themed = getTheme(settings.themeId)
    root.dataset.theme = settings.theme
    root.dataset.layout = settings.layout
    root.dataset.font = settings.fontScale ?? 'normal'
    root.dataset.veil = settings.wallpaperVeil ?? 'balanced'
    // El tema temático fija el matiz; el fondo propio solo sustituye la imagen
    root.style.setProperty('--hue', String((themed ?? getPalette(settings.palette)).hue))
    // Prioridad: imagen propia > fondo elegido de la galería > fondo del tema
    const gallery = getTheme(settings.wallpaperId)
    const wp = settings.wallpaper
      ? `url("${settings.wallpaper}")`
      : gallery
        ? getThemeBackground(gallery)
        : themed
          ? getThemeBackground(themed)
          : 'none'
    root.style.setProperty('--wallpaper', wp)
  }, [
    settings.theme,
    settings.layout,
    settings.fontScale,
    settings.wallpaperVeil,
    settings.palette,
    settings.wallpaper,
    settings.wallpaperId,
    settings.themeId
  ])

  const update = useCallback<SettingsCtx['update']>(
    (patch) => setValue((s) => ({ ...s, ...patch })),
    [setValue]
  )
  const updatePomodoro = useCallback<SettingsCtx['updatePomodoro']>(
    (patch) => setValue((s) => ({ ...s, pomodoro: { ...s.pomodoro, ...patch } })),
    [setValue]
  )
  const updateAudio = useCallback<SettingsCtx['updateAudio']>(
    (patch) => setValue((s) => ({ ...s, audio: { ...s.audio, ...patch } })),
    [setValue]
  )
  const toggleTheme = useCallback(
    () => setValue((s) => ({ ...s, theme: s.theme === 'dark' ? 'light' : 'dark' })),
    [setValue]
  )
  const replaceSettings = useCallback(
    (next: Settings) => setValue({ ...DEFAULT_SETTINGS, ...next }),
    [setValue]
  )

  const api = useMemo(
    () => ({ settings, ready, update, updatePomodoro, updateAudio, toggleTheme, replaceSettings }),
    [settings, ready, update, updatePomodoro, updateAudio, toggleTheme, replaceSettings]
  )
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSettings(): SettingsCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('useSettings debe usarse dentro de <SettingsProvider>')
  return c
}
