import { createElement, lazy, type ComponentProps, type ComponentType } from 'react'

/**
 * Envuelve un módulo dinámico para que, una vez precargado, se renderice de forma
 * síncrona sin pasar por React.lazy/Suspense (evita el retardo de ~300 ms que
 * aplica React 19 al revelar fallbacks de Suspense incluso con promesas ya resueltas).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function preloadableLazy<T extends ComponentType<any>>(
  loader: () => Promise<{ default: T }>
): { Component: ComponentType<ComponentProps<T>>; preload: () => Promise<void> } {
  let Resolved: T | null = null
  let pending: Promise<{ default: T }> | null = null

  const load = (): Promise<{ default: T }> => {
    if (!pending) {
      pending = loader()
        .then((mod) => {
          Resolved = mod.default
          return mod
        })
        .catch((err) => {
          pending = null
          throw err
        })
    }
    return pending
  }

  const Lazy = lazy(load)

  function Preloadable(props: ComponentProps<T>): React.JSX.Element {
    if (Resolved) {
      return createElement(Resolved, props)
    }
    return createElement(Lazy, props)
  }

  return {
    Component: Preloadable,
    preload: () => load().then(() => undefined)
  }
}
