import { useEffect, useRef } from 'react'

export type BackHandler = () => boolean

const stack: BackHandler[] = []

/**
 * Registra un manejador de "atrás" en una pila LIFO.
 * El último manejador registrado se ejecuta primero; si devuelve `true`,
 * consume el evento y detiene la propagación.
 */
export function registerBackHandler(handler: BackHandler): () => void {
  stack.push(handler)
  return () => {
    const idx = stack.lastIndexOf(handler)
    if (idx !== -1) stack.splice(idx, 1)
  }
}

/**
 * Ejecuta el manejador de "atrás" más reciente que devuelva `true`.
 * Devuelve `true` si algún manejador consumió la acción.
 */
export function dispatchBack(): boolean {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i]()) return true
  }
  return false
}

/** Hook de conveniencia para registrar un manejador mientras `active` sea `true`. */
export function useBackHandler(active: boolean, handler: BackHandler): void {
  const ref = useRef(handler)
  useEffect(() => {
    ref.current = handler
  })

  useEffect(() => {
    if (!active) return
    return registerBackHandler(() => ref.current())
  }, [active])
}
