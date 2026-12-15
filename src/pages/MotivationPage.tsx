import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Quote as QuoteIcon, RefreshCw } from 'lucide-react'
import { QUOTES, QUOTE_CATEGORIES, type QuoteCategory } from '../lib/quotes'

const CAT_BY_ID = new Map(QUOTE_CATEGORIES.map((c) => [c.id, c]))

const randomIndex = (exclude = -1): number => {
  let i = Math.floor(Math.random() * QUOTES.length)
  if (QUOTES.length > 1 && i === exclude) i = (i + 1) % QUOTES.length
  return i
}

export default function MotivationPage(): React.JSX.Element {
  const [featured, setFeatured] = useState(() => randomIndex())
  const [filter, setFilter] = useState<QuoteCategory | 'all'>('all')

  const q = QUOTES[featured]
  const list = useMemo(
    () => (filter === 'all' ? QUOTES : QUOTES.filter((x) => x.category === filter)),
    [filter]
  )
  const cat = (id: QuoteCategory): (typeof QUOTE_CATEGORIES)[number] => CAT_BY_ID.get(id)!

  return (
    <div className="space-y-5 pb-16">
      <div className="on-wallpaper px-3 py-2">
        <h1 className="text-2xl font-semibold">Motivación</h1>
      </div>

      <section className="glass relative overflow-hidden p-8">
        <QuoteIcon
          size={90}
          className="absolute -top-2 -right-2 rotate-12 text-accent-soft"
          aria-hidden
        />
        <AnimatePresence mode="wait">
          <motion.div
            key={featured}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25 }}
            className="relative space-y-4"
          >
            <p className="text-xs font-semibold tracking-wide text-accent-strong uppercase">
              {cat(q.category).emoji} {cat(q.category).label}
            </p>
            <blockquote className="text-2xl leading-snug font-semibold">“{q.text}”</blockquote>
            <p className="text-sm leading-relaxed text-muted">{q.why}</p>
          </motion.div>
        </AnimatePresence>
        <button
          onClick={() => setFeatured((i) => randomIndex(i))}
          className="relative mt-5 flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-bg transition hover:scale-105 active:scale-95"
        >
          <RefreshCw size={16} /> Otra frase
        </button>
      </section>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Categorías">
        <Chip active={filter === 'all'} onClick={() => setFilter('all')}>
          Todas
        </Chip>
        {QUOTE_CATEGORIES.map((c) => (
          <Chip key={c.id} active={filter === c.id} onClick={() => setFilter(c.id)}>
            {c.emoji} {c.label}
          </Chip>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <AnimatePresence mode="popLayout">
          {list.map((x) => (
            <motion.article
              key={x.text}
              layout
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="glass space-y-3 p-5"
            >
              <p className="font-medium">“{x.text}”</p>
              <p className="text-sm leading-relaxed text-muted">{x.why}</p>
              <p className="text-xs text-accent-strong">
                {cat(x.category).emoji} {cat(x.category).label}
              </p>
            </motion.article>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

function Chip({
  active,
  onClick,
  children
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
        active ? 'bg-accent text-bg' : 'bg-accent-soft text-muted hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}
