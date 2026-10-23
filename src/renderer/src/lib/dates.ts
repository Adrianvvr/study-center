const DAY = 86_400_000

/** Días desde hoy hasta una fecha 'YYYY-MM-DD' (negativo si ya pasó). */
export function daysLeft(iso: string | null): number | null {
  if (!iso) return null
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

/** Fecha local 'YYYY-MM-DD' (no UTC, para que "hoy" sea el día real de la usuaria). */
export function localDateStr(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Últimos n días (el más antiguo primero) como fechas locales. */
export function lastDays(n: number): string[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (n - 1 - i))
    return localDateStr(d)
  })
}

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
