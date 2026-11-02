export interface PaletteDef {
  id: string
  label: string
  /** Matiz HSL base (0-360) */
  hue: number
  /** Color de muestra para el selector */
  swatch: string
}

export const PALETTES: PaletteDef[] = [
  { id: 'lavender', label: 'Lavanda', hue: 262, swatch: '#b8a4f0' },
  { id: 'rose', label: 'Rosa', hue: 340, swatch: '#f0a4c0' },
  { id: 'mint', label: 'Menta', hue: 160, swatch: '#9fe0c4' },
  { id: 'sky', label: 'Cielo', hue: 205, swatch: '#9fcdf0' },
  { id: 'peach', label: 'Melocotón', hue: 20, swatch: '#f0bfa0' }
]

export const getPalette = (id: string): PaletteDef =>
  PALETTES.find((p) => p.id === id) ?? PALETTES[0]
