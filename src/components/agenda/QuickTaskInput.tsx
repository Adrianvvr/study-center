import { memo, useState } from 'react'
import { Plus } from 'lucide-react'

/** Input aislado para añadir tareas rápidas sin repintar la agenda al teclear. */
const QuickTaskInput = memo(function QuickTaskInput({
  iso,
  placeholder,
  ariaLabel,
  formClassName = 'flex items-center gap-1.5',
  inputClassName,
  showSubmitButton = false,
  onFocusDay,
  onAddTask
}: {
  iso: string
  placeholder: string
  ariaLabel: string
  formClassName?: string
  inputClassName: string
  showSubmitButton?: boolean
  onFocusDay?: (iso: string) => void
  onAddTask: (iso: string, text: string) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        const clean = draft.trim()
        if (!clean) return
        onAddTask(iso, clean)
        setDraft('')
      }}
      onClick={(e) => e.stopPropagation()}
      className={formClassName}
    >
      <input
        value={draft}
        onFocus={() => onFocusDay?.(iso)}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={inputClassName}
      />
      {showSubmitButton && draft.trim() && (
        <button
          type="submit"
          className="flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-[11px] font-semibold text-bg transition hover:opacity-90"
        >
          <Plus size={12} /> Añadir
        </button>
      )}
    </form>
  )
})

export default QuickTaskInput
