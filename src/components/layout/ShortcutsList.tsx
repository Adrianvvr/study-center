import { SHORTCUT_GROUPS } from '../../lib/shortcuts'

export default function ShortcutsList(): React.JSX.Element {
  return (
    <div className="space-y-5">
      {SHORTCUT_GROUPS.map((g) => (
        <section key={g.title}>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
            {g.title}
          </h3>
          <ul className="space-y-1.5">
            {g.items.map((s) => (
              <li key={s.label} className="flex items-center justify-between gap-4 text-sm">
                <span>{s.label}</span>
                <span className="flex shrink-0 gap-1">
                  {s.keys.map((k) => (
                    <kbd
                      key={k}
                      className="rounded-md border border-line bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-strong"
                    >
                      {k}
                    </kbd>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
