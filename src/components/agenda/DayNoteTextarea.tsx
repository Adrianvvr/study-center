import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * Área de texto diaria aislada con autoguardado debounced y autoajuste opcional de altura.
 * Evita repintar la agenda en cada pulsación de tecla y vuelca cambios al perder foco o desmontar.
 */
const DayNoteTextarea = memo(function DayNoteTextarea({
  iso,
  value,
  placeholder,
  ariaLabel,
  rows = 3,
  autoGrow = false,
  autoFocus = false,
  className,
  onFocusDay,
  onCommit
}: {
  iso: string
  value: string
  placeholder?: string
  ariaLabel?: string
  rows?: number
  autoGrow?: boolean
  autoFocus?: boolean
  className?: string
  onFocusDay?: (iso: string) => void
  onCommit: (iso: string, text: string) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(value)
  const elRef = useRef<HTMLTextAreaElement>(null)
  const focusedRef = useRef(false)
  const dirtyRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestRef = useRef({ iso, draft, onCommit })

  useEffect(() => {
    // Si cambió de día con cambios pendientes del día anterior, volcamos antes de sincronizar
    if (latestRef.current.iso !== iso && dirtyRef.current) {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
      dirtyRef.current = false
      latestRef.current.onCommit(latestRef.current.iso, latestRef.current.draft)
    }
    latestRef.current.iso = iso
    latestRef.current.onCommit = onCommit
    if (!focusedRef.current || latestRef.current.draft !== value) {
      if (!focusedRef.current) {
        setDraft(value)
        latestRef.current.draft = value
      }
    }
  }, [value, iso, onCommit])

  useLayoutEffect(() => {
    if (!autoGrow) return
    const el = elRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(76, el.scrollHeight)}px`
  }, [draft, autoGrow, iso])

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
      if (dirtyRef.current) {
        dirtyRef.current = false
        latestRef.current.onCommit(latestRef.current.iso, latestRef.current.draft)
      }
    }
  }, [])

  return (
    <textarea
      ref={elRef}
      value={draft}
      autoFocus={autoFocus}
      placeholder={placeholder}
      aria-label={ariaLabel}
      rows={rows}
      onFocus={() => {
        focusedRef.current = true
        onFocusDay?.(iso)
      }}
      onBlur={() => {
        focusedRef.current = false
        if (timerRef.current !== null) {
          clearTimeout(timerRef.current)
          timerRef.current = null
        }
        if (dirtyRef.current) {
          dirtyRef.current = false
          onCommit(iso, latestRef.current.draft)
        }
      }}
      onChange={(e) => {
        const next = e.target.value
        dirtyRef.current = true
        setDraft(next)
        latestRef.current.draft = next
        if (timerRef.current !== null) clearTimeout(timerRef.current)
        timerRef.current = setTimeout(() => {
          timerRef.current = null
          if (dirtyRef.current) {
            dirtyRef.current = false
            latestRef.current.onCommit(latestRef.current.iso, latestRef.current.draft)
          }
        }, 140)
      }}
      className={className}
    />
  )
})

export default DayNoteTextarea
