// Fotos de fondo: assets/wallpapers/<id-del-tema>.jpg
const IMAGES = import.meta.glob('../assets/wallpapers/*.jpg', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

// Miniaturas ligeras (400px) para las tarjetas de vista previa en Ajustes
const THUMBS = import.meta.glob('../assets/wallpapers/thumbs/*.jpg', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

/** URL de la foto de un tema (undefined si el tema no tiene foto). */
export const getThemeImage = (id: string | null | undefined): string | undefined =>
  id ? IMAGES[`../assets/wallpapers/${id}.jpg`] : undefined

/** URL de miniatura optimizada para tarjetas de Ajustes (con respaldo a la foto completa). */
export const getThemeThumb = (id: string | null | undefined): string | undefined =>
  id ? (THUMBS[`../assets/wallpapers/thumbs/${id}.jpg`] ?? getThemeImage(id)) : undefined

const fallbackCache = new Map<string, string>()

/** Fondo CSS completo de un tema: foto si existe, si no su degradado calculado bajo demanda. */
export function getThemeBackground(t: ThemeDef): string {
  const img = getThemeImage(t.id)
  if (img) return `url("${img}")`
  let cached = fallbackCache.get(t.id)
  if (!cached) {
    cached = typeof t.wallpaper === 'function' ? t.wallpaper() : t.wallpaper
    fallbackCache.set(t.id, cached)
  }
  return cached
}

export interface ThemeDef {
  id: string
  label: string
  emoji: string
  /** Matiz HSL que tiñe barra lateral, iconos, botones, etc. */
  hue: number
  mode: 'light' | 'dark'
  /** Fondo de pantalla del tema (valor CSS o generador perezoso) */
  wallpaper: string | (() => string)
  /** Colores de la miniatura */
  swatch: [string, string]
}

/** Genera un SVG de partículas (nieve, hojas, estrellas...) como data-URI determinista. */
function particles(color: string, count: number, maxR: number, opacity = 0.7): string {
  let seed = 7
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  let dots = ''
  for (let i = 0; i < count; i++) {
    dots += `<circle cx='${(rnd() * 1600).toFixed(0)}' cy='${(rnd() * 900).toFixed(0)}' r='${(
      0.8 +
      rnd() * maxR
    ).toFixed(1)}' fill='${color}' fill-opacity='${(0.25 + rnd() * opacity).toFixed(2)}'/>`
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900' preserveAspectRatio='xMidYMid slice'>${dots}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

/** Olas SVG para el tema marino. */
function waves(color: string, opacity: number, y: number): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900' preserveAspectRatio='none'><path d='M0 ${y} Q 200 ${y - 70} 400 ${y} T 800 ${y} T 1200 ${y} T 1600 ${y} V900 H0Z' fill='${color}' fill-opacity='${opacity}'/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

export const THEMES: ThemeDef[] = [
  {
    id: 'marino',
    label: 'Marino',
    emoji: '🌊',
    hue: 200,
    mode: 'dark',
    swatch: ['#0b3a5b', '#38bdf8'],
    wallpaper: () =>
      `${waves('#38bdf8', 0.25, 650)}, ${waves('#0ea5e9', 0.3, 760)}, ${waves('#0369a1', 0.5, 840)}, radial-gradient(circle at 75% 15%, #7dd3fc55, transparent 30%), linear-gradient(180deg, #0c4a6e 0%, #082f49 60%, #04182a 100%)`
  },
  {
    id: 'navidad',
    label: 'Navidad',
    emoji: '🎄',
    hue: 355,
    mode: 'dark',
    swatch: ['#14532d', '#ef4444'],
    wallpaper: () =>
      `${particles('#ffffff', 90, 3.2)}, radial-gradient(circle at 20% 80%, #dc262655, transparent 40%), radial-gradient(circle at 85% 25%, #facc1540, transparent 25%), linear-gradient(160deg, #052e16 0%, #14532d 55%, #7f1d1d 100%)`
  },
  {
    id: 'otono',
    label: 'Otoño',
    emoji: '🍂',
    hue: 28,
    mode: 'dark',
    swatch: ['#7c2d12', '#f59e0b'],
    wallpaper: () =>
      `${particles('#fbbf24', 45, 5, 0.6)}, radial-gradient(circle at 80% 20%, #fb923c66, transparent 35%), radial-gradient(circle at 15% 85%, #b4530955, transparent 45%), linear-gradient(160deg, #431407 0%, #7c2d12 50%, #92400e 100%)`
  },
  {
    id: 'invierno',
    label: 'Invierno',
    emoji: '❄️',
    hue: 210,
    mode: 'light',
    swatch: ['#e0f2fe', '#60a5fa'],
    wallpaper: () =>
      `${particles('#ffffff', 140, 3.5, 0.9)}, radial-gradient(circle at 50% 0%, #ffffffaa, transparent 50%), linear-gradient(180deg, #bae6fd 0%, #dbeafe 50%, #f1f5f9 100%)`
  },
  {
    id: 'relaxed',
    label: 'Relaxed',
    emoji: '🍃',
    hue: 165,
    mode: 'light',
    swatch: ['#d1fae5', '#5eead4'],
    wallpaper: `radial-gradient(circle at 20% 25%, #a7f3d0aa, transparent 40%), radial-gradient(circle at 80% 70%, #99f6e4aa, transparent 45%), radial-gradient(circle at 60% 10%, #fef3c799, transparent 30%), linear-gradient(135deg, #ecfdf5 0%, #ccfbf1 100%)`
  },
  {
    id: 'atardecer',
    label: 'Atardecer',
    emoji: '🌇',
    hue: 335,
    mode: 'dark',
    swatch: ['#9d174d', '#fb923c'],
    wallpaper: `radial-gradient(circle at 50% 78%, #fde68a 0%, #fb923c 12%, transparent 40%), linear-gradient(180deg, #312e81 0%, #9d174d 45%, #f97316 85%, #fbbf24 100%)`
  },
  {
    id: 'bosque',
    label: 'Bosque',
    emoji: '🌲',
    hue: 145,
    mode: 'dark',
    swatch: ['#052e16', '#4ade80'],
    wallpaper: () =>
      `${particles('#bef264', 40, 2.2, 0.8)}, radial-gradient(circle at 70% 10%, #86efac33, transparent 35%), linear-gradient(170deg, #022c22 0%, #064e3b 50%, #14532d 100%)`
  },
  {
    id: 'galaxia',
    label: 'Galaxia',
    emoji: '🌌',
    hue: 270,
    mode: 'dark',
    swatch: ['#1e1b4b', '#a78bfa'],
    wallpaper: () =>
      `${particles('#ffffff', 220, 1.8, 0.95)}, radial-gradient(circle at 25% 30%, #7c3aed66, transparent 40%), radial-gradient(circle at 75% 70%, #db277755, transparent 40%), linear-gradient(160deg, #0f0a2a 0%, #1e1b4b 60%, #020617 100%)`
  },
  {
    id: 'sakura',
    label: 'Sakura',
    emoji: '🌸',
    hue: 345,
    mode: 'light',
    swatch: ['#fce7f3', '#f472b6'],
    wallpaper: () =>
      `${particles('#f472b6', 55, 6, 0.6)}, radial-gradient(circle at 85% 15%, #fbcfe8, transparent 40%), linear-gradient(150deg, #fff1f2 0%, #fce7f3 55%, #fbcfe8 100%)`
  },
  {
    id: 'desierto',
    label: 'Desierto',
    emoji: '🏜️',
    hue: 38,
    mode: 'light',
    swatch: ['#fef3c7', '#f59e0b'],
    wallpaper: `radial-gradient(circle at 85% 18%, #fde047, #fbbf2455 8%, transparent 25%), linear-gradient(180deg, #fed7aa 0%, #fde68a 55%, #fcd34d 100%)`
  },
  {
    id: 'cafe',
    label: 'Café',
    emoji: '☕',
    hue: 25,
    mode: 'dark',
    swatch: ['#292524', '#d6a77a'],
    wallpaper: `radial-gradient(circle at 30% 20%, #a1621f33, transparent 45%), radial-gradient(circle at 80% 80%, #78350f44, transparent 50%), linear-gradient(160deg, #1c1917 0%, #292524 60%, #44281a 100%)`
  },
  {
    id: 'cyberpunk',
    label: 'Cyberpunk',
    emoji: '🌆',
    hue: 305,
    mode: 'dark',
    swatch: ['#0f0326', '#22d3ee'],
    wallpaper: `radial-gradient(circle at 15% 80%, #22d3ee55, transparent 35%), radial-gradient(circle at 85% 20%, #e879f966, transparent 38%), linear-gradient(135deg, #0f0326 0%, #1e0b4a 55%, #04111f 100%)`
  },
  {
    id: 'primavera',
    label: 'Primavera',
    emoji: '🌷',
    hue: 95,
    mode: 'light',
    swatch: ['#ecfccb', '#a3e635'],
    wallpaper: () =>
      `${particles('#fb7185', 30, 5, 0.6)}, radial-gradient(circle at 20% 80%, #bef26488, transparent 45%), radial-gradient(circle at 80% 20%, #fef08a88, transparent 35%), linear-gradient(160deg, #f7fee7 0%, #d9f99d 100%)`
  }
]

const THEME_BY_ID = new Map(THEMES.map((t) => [t.id, t]))

export const getTheme = (id: string | null | undefined): ThemeDef | undefined =>
  id ? THEME_BY_ID.get(id) : undefined
