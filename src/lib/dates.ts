const DAY = 86_400_000
const MAX_CACHE = 512

const FULL_DATE_FMT = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric'
})

const SHORT_DATE_FMT = new Intl.DateTimeFormat('es-ES', {
  weekday: 'short',
  day: 'numeric',
  month: 'short'
})

const LONG_DATE_FMT = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long'
})

const DETAIL_DATE_FMT = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric'
})

const DAY_MONTH_FMT = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short'
})

const DAY_MONTH_TIME_FMT = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit'
})

const fullDateCache = new Map<string, string>()
const shortDateCache = new Map<string, string>()
const longDateCache = new Map<string, string>()
const detailDateCache = new Map<string, string>()

function cacheSet(map: Map<string, string>, key: string, val: string): string {
  if (map.size >= MAX_CACHE) map.clear()
  map.set(key, val)
  return val
}

function parseIsoDate(iso: string): Date {
  if (iso.length === 10 && iso.charCodeAt(4) === 45 && iso.charCodeAt(7) === 45) {
    const y = Number(iso.slice(0, 4))
    const m = Number(iso.slice(5, 7))
    const d = Number(iso.slice(8, 10))
    if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) {
      return new Date(y, m - 1, d)
    }
  }
  return new Date(iso + 'T00:00:00')
}

/** Días desde hoy hasta una fecha 'YYYY-MM-DD' (negativo si ya pasó). */
export function daysLeft(iso: string | null): number | null {
  if (!iso) return null
  if (iso.length === 10 && iso.charCodeAt(4) === 45 && iso.charCodeAt(7) === 45) {
    const y = Number(iso.slice(0, 4))
    const m = Number(iso.slice(5, 7))
    const d = Number(iso.slice(8, 10))
    if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) {
      const now = new Date()
      const targetUtc = Date.UTC(y, m - 1, d)
      const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
      return Math.round((targetUtc - todayUtc) / DAY)
    }
  }
  const target = new Date(iso + 'T00:00:00').getTime()
  const today = new Date().setHours(0, 0, 0, 0)
  return Math.round((target - today) / DAY)
}

export function daysLabel(d: number): string {
  if (d < 0) return `hace ${-d} d`
  if (d === 0) return 'hoy'
  if (d === 1) return 'mañana'
  return `en ${d} días`
}

/** Texto descriptivo del tiempo restante en días para recordatorios */
export function remainingDaysText(d: number | null): string {
  if (d === null) return ''
  if (d < 0) return `hace ${-d} día${-d === 1 ? '' : 's'} (vencido)`
  if (d === 0) return 'hoy'
  if (d === 1) return 'mañana (1 día)'
  return `en ${d} días`
}

/** Formato legible día/mes/año: '28 oct 2026' */
export function formatFullDate(iso: string | null): string {
  if (!iso) return ''
  const cached = fullDateCache.get(iso)
  if (cached !== undefined) return cached
  return cacheSet(fullDateCache, iso, FULL_DATE_FMT.format(parseIsoDate(iso)))
}

/** Fecha local 'YYYY-MM-DD' (no UTC, para que "hoy" sea el día real de la usuaria). */
export function localDateStr(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Últimos n días (el más antiguo primero) como fechas locales. */
export function lastDays(n: number): string[] {
  const base = new Date()
  const y = base.getFullYear()
  const m = base.getMonth()
  const d = base.getDate()
  return Array.from({ length: n }, (_, i) => localDateStr(new Date(y, m, d - (n - 1 - i))))
}

/** Fecha local 'YYYY-MM-DD' dentro de n días (desde hoy, o desde `from`). */
export function addDays(n: number, from?: string | null): string {
  const d = from ? parseIsoDate(from) : new Date()
  d.setDate(d.getDate() + n)
  return localDateStr(d)
}

/** 'mié 28 oct' */
export function shortDate(iso: string): string {
  const cached = shortDateCache.get(iso)
  if (cached !== undefined) return cached
  return cacheSet(shortDateCache, iso, SHORT_DATE_FMT.format(parseIsoDate(iso)))
}

/** Formato largo español con día de semana capitalizado sin tocar preposiciones: 'Viernes, 4 de diciembre'. */
export function formatLongDate(iso: string): string {
  const cached = longDateCache.get(iso)
  if (cached !== undefined) return cached
  const s = LONG_DATE_FMT.format(parseIsoDate(iso))
  return cacheSet(longDateCache, iso, s ? s.charAt(0).toUpperCase() + s.slice(1) : '')
}

/** Formato detallado completo con primera letra en mayúscula sin tocar preposiciones: 'Viernes, 4 de diciembre de 2026' */
export function formatDetailDate(iso: string): string {
  const cached = detailDateCache.get(iso)
  if (cached !== undefined) return cached
  const s = DETAIL_DATE_FMT.format(parseIsoDate(iso))
  return cacheSet(detailDateCache, iso, s ? s.charAt(0).toUpperCase() + s.slice(1) : '')
}

/** Formato corto '4 dic' para timestamps ISO de notas */
export function formatDayMonth(isoTimestamp: string): string {
  return DAY_MONTH_FMT.format(new Date(isoTimestamp))
}

/** Formato '4 dic, 14:30' para pie del editor de notas */
export function formatDayMonthTime(isoTimestamp: string): string {
  return DAY_MONTH_TIME_FMT.format(new Date(isoTimestamp))
}

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
