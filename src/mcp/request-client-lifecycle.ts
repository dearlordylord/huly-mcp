import type { ClientBundle } from "../runtime/client-resolver.js"

export interface RequestClientLease<A = ClientBundle> {
  readonly bundle: A
  readonly close: () => void | Promise<void>
}

export interface RequestClientLifecycle<A = ClientBundle> {
  readonly resolve: () => Promise<A>
  readonly retain: () => () => void
  readonly close: () => Promise<void>
}

/**
 * Lazily acquires at most one request-scoped Huly client bundle and releases it
 * exactly once. Closing an unused lifecycle is intentionally a no-op.
 */
export const createRequestClientLifecycle = <A>(
  acquire: (signal: AbortSignal) => Promise<RequestClientLease<A>>
): RequestClientLifecycle<A> => {
  const acquisitionAbort = new AbortController()
  let state:
    | { readonly kind: "open"; lease?: Promise<RequestClientLease<A>> }
    | { readonly kind: "closed"; readonly completion: Promise<void> } = { kind: "open" }
  let activeUsers = 0
  let resolveIdle: (() => void) | undefined

  const retain = (): (() => void) => {
    if (state.kind === "closed") throw new Error("Request-scoped Huly clients are already closed")
    activeUsers++
    let released = false
    return () => {
      if (released) return
      released = true
      activeUsers--
      if (activeUsers === 0) resolveIdle?.()
    }
  }

  const resolve = async (): Promise<A> => {
    const current = state
    if (current.kind === "closed") throw new Error("Request-scoped Huly clients are already closed")
    if (current.lease === undefined) {
      const pending = Promise.withResolvers<RequestClientLease<A>>()
      // Acquisition can synchronously reenter resolve or close.
      current.lease = pending.promise
      try {
        pending.resolve(acquire(acquisitionAbort.signal))
      } catch (error) {
        pending.reject(error)
      }
    }
    return bundleWhileOpen(await current.lease)
  }

  const bundleWhileOpen = (lease: RequestClientLease<A>): A => {
    if (state.kind === "closed") {
      throw new Error("Request-scoped Huly clients were closed during acquisition")
    }
    return lease.bundle
  }

  const close = (): Promise<void> => {
    if (state.kind === "closed") return state.completion
    const pending = state.lease
    const idle =
      activeUsers === 0
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            resolveIdle = resolve
          })
    const completion = idle.then(() =>
      pending === undefined
        ? undefined
        : pending.then(
            async (lease) => {
              await lease.close()
            },
            () => {
              // A failed acquisition has no acquired resource to release.
            }
          )
    )
    // Abort dispatch runs listeners synchronously.
    state = { kind: "closed", completion }
    acquisitionAbort.abort()
    return completion
  }

  return { resolve, retain, close }
}
