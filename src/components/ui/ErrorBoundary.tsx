import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
  resetKey?: unknown
  label?: string
  compact?: boolean
}

interface State {
  error: Error | null
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', this.props.label, error, info)
  }

  componentDidUpdate(prevProps: Props): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null })
    }
  }

  private handleRetry = (): void => {
    this.setState({ error: null })
  }

  render(): ReactNode {
    const { error } = this.state
    const { children, label, compact } = this.props
    if (!error) return children

    return (
      <div
        role="alert"
        className={`flex h-full w-full items-center justify-center ${compact ? 'p-4' : 'p-8'}`}
      >
        <div
          className={`glass w-full max-w-md space-y-3 border border-line text-center ${
            compact ? 'p-5' : 'p-6'
          }`}
        >
          <h2 className="text-base font-semibold text-ink">
            Algo salió mal{label ? ` en ${label}` : ''}
          </h2>
          {error.message && (
            <p className="rounded-lg border border-line bg-surface px-3 py-2 text-xs break-words text-muted">
              {error.message}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-bg transition hover:opacity-90"
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-medium text-ink transition hover:bg-accent-soft"
            >
              Recargar la app
            </button>
          </div>
        </div>
      </div>
    )
  }
}
