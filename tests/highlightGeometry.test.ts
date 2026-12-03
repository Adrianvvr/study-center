import { describe, expect, it } from 'vitest'
import { mergeLineRects } from '../src/components/subjects/pdf/highlightGeometry'

describe('src/components/subjects/pdf/highlightGeometry', () => {
  it('devuelve vacío si no hay rectángulos', () => {
    expect(mergeLineRects([])).toEqual([])
  })

  it('fusiona fragmentos adyacentes en la misma línea visual', () => {
    const res = mergeLineRects([
      { x: 0.1, y: 0.2, w: 0.1, h: 0.02 },
      { x: 0.21, y: 0.202, w: 0.12, h: 0.02 }
    ])
    expect(res).toEqual([[0.1, 0.2, 0.23, 0.022]])
  })

  it('mantiene separadas columnas distantes en la misma línea y líneas distintas', () => {
    const res = mergeLineRects([
      { x: 0.08, y: 0.2, w: 0.15, h: 0.02 },
      { x: 0.55, y: 0.2, w: 0.15, h: 0.02 },
      { x: 0.08, y: 0.3, w: 0.2, h: 0.02 }
    ])
    expect(res).toEqual([
      [0.08, 0.2, 0.15, 0.02],
      [0.55, 0.2, 0.15, 0.02],
      [0.08, 0.3, 0.2, 0.02]
    ])
  })
})
