import { describe, it, expect, vi } from 'vitest'
import { dispatchBack, registerBackHandler } from '../src/lib/backHandler'

describe('backHandler', () => {
  it('returns false when no handlers are registered', () => {
    expect(dispatchBack()).toBe(false)
  })

  it('executes handlers in LIFO order and stops when one consumes the event', () => {
    const calls: string[] = []
    const unregRoot = registerBackHandler(() => {
      calls.push('root')
      return true
    })
    const unregModal = registerBackHandler(() => {
      calls.push('modal')
      return true
    })

    expect(dispatchBack()).toBe(true)
    expect(calls).toEqual(['modal'])

    unregModal()
    expect(dispatchBack()).toBe(true)
    expect(calls).toEqual(['modal', 'root'])

    unregRoot()
    expect(dispatchBack()).toBe(false)
  })

  it('falls through to lower handlers when the top handler returns false', () => {
    const rootSpy = vi.fn(() => true)
    const passthroughSpy = vi.fn(() => false)

    const unregRoot = registerBackHandler(rootSpy)
    const unregTop = registerBackHandler(passthroughSpy)

    expect(dispatchBack()).toBe(true)
    expect(passthroughSpy).toHaveBeenCalledTimes(1)
    expect(rootSpy).toHaveBeenCalledTimes(1)

    unregTop()
    unregRoot()
  })

  it('unregistering a middle handler leaves the rest of the stack intact', () => {
    const order: string[] = []
    const u1 = registerBackHandler(() => {
      order.push('first')
      return true
    })
    const u2 = registerBackHandler(() => {
      order.push('second')
      return true
    })
    const u3 = registerBackHandler(() => {
      order.push('third')
      return true
    })

    u2()
    expect(dispatchBack()).toBe(true)
    expect(order).toEqual(['third'])

    u3()
    expect(dispatchBack()).toBe(true)
    expect(order).toEqual(['third', 'first'])

    u1()
    expect(dispatchBack()).toBe(false)
  })
})
