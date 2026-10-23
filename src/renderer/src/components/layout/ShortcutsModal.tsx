import { AnimatePresence, motion } from 'framer-motion'
import { Keyboard, X } from 'lucide-react'
import ShortcutsList from './ShortcutsList'

export default function ShortcutsModal({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): React.JSX.Element {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-bg/70 p-6 backdrop-blur-sm"
        >
          <motion.div
            role="dialog"
            aria-label="Atajos de teclado"
            initial={{ scale: 0.95, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="glass max-h-full w-full max-w-md space-y-4 overflow-y-auto p-6 shadow-2xl"
          >
            <header className="flex items-center gap-2">
              <Keyboard size={20} className="text-accent-strong" />
              <h2 className="flex-1 text-lg font-semibold">Atajos de teclado</h2>
              <button onClick={onClose} aria-label="Cerrar" className="text-muted hover:text-ink">
                <X size={18} />
              </button>
            </header>
            <ShortcutsList />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
