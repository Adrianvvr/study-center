import { memo, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Keyboard, X } from 'lucide-react'
import ShortcutsList from './ShortcutsList'
import { useDialogA11y } from '../../hooks/useDialogA11y'

const ShortcutsModal = memo(function ShortcutsModal({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): React.JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null)
  useDialogA11y(open, onClose, panelRef)

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-bg/70 p-6 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] backdrop-blur-sm"
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="shortcuts-title"
            tabIndex={-1}
            initial={{ scale: 0.95, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="glass max-h-full w-full max-w-md space-y-4 overflow-y-auto p-6 shadow-2xl outline-none"
          >
            <header className="flex items-center gap-2">
              <Keyboard size={20} className="text-accent-strong" />
              <h2 id="shortcuts-title" className="flex-1 text-lg font-semibold">
                Atajos de teclado
              </h2>
              <button
                onClick={onClose}
                aria-label="Cerrar"
                title="Cerrar (Esc)"
                data-autofocus
                className="rounded-lg p-1 text-muted hover:bg-accent-soft hover:text-ink"
              >
                <X size={18} />
              </button>
            </header>
            <ShortcutsList />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
})

export default ShortcutsModal
