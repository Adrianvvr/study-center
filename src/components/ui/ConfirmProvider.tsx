import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, X } from 'lucide-react'
import { useDialogA11y } from '../../hooks/useDialogA11y'

export interface ConfirmOptions {
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'accent'
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>

const Ctx = createContext<ConfirmFn | null>(null)

/**
 * Diálogo de confirmación propio coherente con el tema de Study Center.
 * Sustituye a `window.confirm()` nativo, con foco atrapado, cierre por Esc y retorno de foco.
 */
export function ConfirmProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [state, setState] = useState<{
    opts: ConfirmOptions
    resolve: (value: boolean) => void
  } | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const finish = useCallback((value: boolean) => {
    setState((cur) => {
      cur?.resolve(value)
      return null
    })
  }, [])

  const confirm = useCallback<ConfirmFn>((opts) => {
    return new Promise<boolean>((resolve) => {
      setState((prev) => {
        prev?.resolve(false)
        return { opts, resolve }
      })
    })
  }, [])

  useDialogA11y(Boolean(state), () => finish(false), panelRef)

  const tone = state?.opts.tone ?? 'danger'

  return (
    <Ctx.Provider value={confirm}>
      {children}
      {state &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))] backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) finish(false)
            }}
          >
            <div
              ref={panelRef}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="confirm-dialog-title"
              aria-describedby={state.opts.description ? 'confirm-dialog-desc' : undefined}
              tabIndex={-1}
              className="glass w-full max-w-md space-y-4 bg-surface-strong p-5 shadow-2xl outline-none"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      tone === 'danger'
                        ? 'bg-red-500/15 text-red-400'
                        : 'bg-accent-soft text-accent-strong'
                    }`}
                  >
                    <AlertTriangle size={17} />
                  </span>
                  <div>
                    <h2 id="confirm-dialog-title" className="text-base font-bold text-ink">
                      {state.opts.title}
                    </h2>
                    {state.opts.description && (
                      <p
                        id="confirm-dialog-desc"
                        className="mt-1 text-xs leading-relaxed whitespace-pre-line text-muted"
                      >
                        {state.opts.description}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => finish(false)}
                  aria-label="Cerrar"
                  className="rounded-lg p-1 text-muted transition hover:bg-surface hover:text-ink"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  data-autofocus
                  onClick={() => finish(false)}
                  className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-medium text-muted transition hover:text-ink"
                >
                  {state.opts.cancelLabel ?? 'Cancelar'}
                </button>
                <button
                  type="button"
                  onClick={() => finish(true)}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    tone === 'danger'
                      ? 'bg-red-500 text-white hover:bg-red-600'
                      : 'bg-accent text-bg hover:opacity-90'
                  }`}
                >
                  {state.opts.confirmLabel ?? 'Eliminar'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </Ctx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useConfirm(): ConfirmFn {
  const fn = useContext(Ctx)
  if (!fn) throw new Error('useConfirm debe usarse dentro de <ConfirmProvider>')
  return fn
}
