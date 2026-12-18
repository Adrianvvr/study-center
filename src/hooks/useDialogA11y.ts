import { useEffect, useRef, type RefObject } from 'react'
import { registerBackHandler } from '../lib/backHandler'

/** Pila de diálogos abiertos: solo el de arriba responde a Esc y atrapa el foco. */
const stack: symbol[] = []

/** true si hay algún diálogo modal abierto (los atajos globales lo consultan). */
export function isDialogOpen(): boolean {
  return stack.length > 0
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  )
}

/**
 * Accesibilidad básica para diálogos modales:
 * - Mueve el foco al diálogo al abrirse (al elemento con `data-autofocus` o al primero enfocable).
 * - Mantiene el foco dentro con Tab / Shift+Tab.
 * - Cierra con Esc (sin que el atajo global de Esc se dispare también).
 * - Devuelve el foco al elemento que lo tenía al cerrarse.
 */
export function useDialogA11y(
  open: boolean,
  onClose: () => void,
  ref: RefObject<HTMLElement | null>
): void {
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    if (!open) return
    const id = Symbol('dialog')
    stack.push(id)
    const previous = document.activeElement as HTMLElement | null

    // Espera a que el contenido esté montado (animaciones de entrada incluidas)
    const raf = requestAnimationFrame(() => {
      const root = ref.current
      if (!root || root.contains(document.activeElement)) return
      const target = root.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(root)[0]
      ;(target ?? root).focus({ preventScroll: true })
    })

    const onKeyDown = (e: KeyboardEvent): void => {
      if (stack[stack.length - 1] !== id) return
      const root = ref.current
      if (!root) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const items = focusables(root)
      if (items.length === 0) {
        e.preventDefault()
        root.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || !root.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !root.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }

    // Fase de captura en document: se ejecuta antes que el listener global de window
    document.addEventListener('keydown', onKeyDown, true)
    const unregisterBack = registerBackHandler(() => {
      if (stack[stack.length - 1] !== id) return false
      onCloseRef.current()
      return true
    })
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onKeyDown, true)
      unregisterBack()
      const i = stack.indexOf(id)
      if (i !== -1) stack.splice(i, 1)
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true })
    }
  }, [open, ref])
}
