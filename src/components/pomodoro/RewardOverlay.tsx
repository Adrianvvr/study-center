import { memo, useEffect, useMemo, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Heart, Sparkles, Star } from 'lucide-react'
import { usePomodoro } from '../../context/PomodoroContext'
import { useDialogA11y } from '../../hooks/useDialogA11y'

const MESSAGES = [
  '¡Sesión completada! Lo estás haciendo genial 🌸',
  '¡Un paso más cerca de tu meta! ✨',
  'Tu yo del futuro te lo agradece 💜',
  '¡Qué constancia! Mereces un descanso ☕'
]
const ICONS = [Sparkles, Star, Heart]

/** Animación de recompensa al terminar una sesión de estudio. */
const RewardOverlay = memo(function RewardOverlay(): React.JSX.Element {
  const { rewardVisible, rewardId, sessions, dismissReward } = usePomodoro()
  const panelRef = useRef<HTMLDivElement>(null)
  useDialogA11y(rewardVisible, dismissReward, panelRef)

  useEffect(() => {
    if (!rewardVisible) return
    const t = setTimeout(dismissReward, 6000)
    return () => clearTimeout(t)
  }, [rewardVisible, rewardId, dismissReward])

  // Partículas deterministas por sesión (solo se calculan si está visible)
  const particles = useMemo(() => {
    if (!rewardVisible) return []
    return Array.from({ length: 24 }, (_, i) => {
      const angle = (i / 24) * Math.PI * 2 + rewardId
      const dist = 160 + ((i * 53 + rewardId * 31) % 140)
      return {
        i,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist - 40,
        rotate: (i * 47) % 360,
        size: 14 + ((i * 7) % 14),
        Icon: ICONS[i % ICONS.length],
        delay: (i % 6) * 0.04
      }
    })
  }, [rewardVisible, rewardId])

  return (
    <AnimatePresence>
      {rewardVisible && (
        <motion.div
          key={rewardId}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={dismissReward}
          className="fixed inset-0 z-[65] flex cursor-pointer items-center justify-center bg-bg/70 backdrop-blur-sm"
        >
          {particles.map(({ i, x, y, rotate, size, Icon, delay }) => (
            <motion.span
              key={i}
              aria-hidden
              className="absolute text-accent-strong"
              initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
              animate={{ x, y: [0, y, y + 120], scale: [0, 1, 0.8], rotate, opacity: [1, 1, 0] }}
              transition={{ duration: 2.2, delay, ease: 'easeOut' }}
            >
              <Icon size={size} fill="currentColor" />
            </motion.span>
          ))}

          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Sesión completada"
            tabIndex={-1}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                dismissReward()
              }
            }}
            initial={{ scale: 0.6, y: 30, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 18 }}
            className="glass relative max-w-sm space-y-3 p-8 text-center shadow-2xl outline-none"
          >
            <motion.div
              animate={{ rotate: [0, -12, 12, -8, 8, 0], scale: [1, 1.15, 1] }}
              transition={{ duration: 1.2, delay: 0.3 }}
              className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-accent text-bg"
            >
              <Sparkles size={32} />
            </motion.div>
            <p className="text-lg font-semibold">{MESSAGES[(sessions - 1) % MESSAGES.length]}</p>
            <p className="text-sm text-muted">
              {sessions} {sessions === 1 ? 'sesión completada' : 'sesiones completadas'} hoy
            </p>
            <p className="text-xs text-muted/80">Toca o pulsa Esc para continuar</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
})

export default RewardOverlay
