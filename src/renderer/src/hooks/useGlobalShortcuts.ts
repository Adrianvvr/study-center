import { useEffect, useRef } from 'react'

export interface ShortcutActions {
  togglePomodoro: () => void
  resetPomodoro: () => void
  skipPomodoro: () => void
  goToPage: (index: number) => void
  toggleFocus: () => void
  toggleTheme: () => void
  toggleHelp: () => void
  /** Devuelve true si Esc ha cerrado algo */
  escape: () => boolean
}

const NON_TEXT_INPUTS = ['button', 'checkbox', 'radio', 'range', 'submit', 'file', 'color']

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  if (el.isContentEditable) return true
  const tag = el.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') return !NON_TEXT_INPUTS.includes((el as HTMLInputElement).type)
  return false
}

/** Atajos globales. El listener es estable; siempre llama a las últimas acciones. */
export function useGlobalShortcuts(actions: ShortcutActions): void {
  const ref = useRef(actions)
  useEffect(() => {
    ref.current = actions
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const a = ref.current
      const mod = e.ctrlKey || e.metaKey
      const typing = isTyping(e.target)
      const key = e.key.toLowerCase()

      // Combinaciones con modificador: funcionan incluso escribiendo
      if (mod && e.shiftKey && key === 'f') {
        e.preventDefault()
        return a.toggleFocus()
      }
      if (mod && e.shiftKey && key === 't') {
        e.preventDefault()
        return a.toggleTheme()
      }
      if (mod && !e.shiftKey && !e.altKey && /^[1-6]$/.test(e.key)) {
        e.preventDefault()
        return a.goToPage(Number(e.key) - 1)
      }
      if (e.altKey && !mod && key === 'r') {
        e.preventDefault()
        return a.resetPomodoro()
      }
      if (e.altKey && !mod && key === 's') {
        e.preventDefault()
        return a.skipPomodoro()
      }
      if (e.key === 'F1') {
        e.preventDefault()
        return a.toggleHelp()
      }
      if (e.key === 'Escape') {
        if (a.escape()) e.preventDefault()
        return
      }

      // Teclas sueltas: solo si no se está escribiendo
      if (typing || mod || e.altKey) return
      if (e.key === ' ') {
        e.preventDefault()
        if (!e.repeat) a.togglePomodoro()
      } else if (e.key === '?') {
        e.preventDefault()
        a.toggleHelp()
      }
    }

    // Evita que Espacio "pulse" el botón enfocado al soltar la tecla
    const onKeyUp = (e: KeyboardEvent): void => {
      if (e.key === ' ' && !isTyping(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])
}
