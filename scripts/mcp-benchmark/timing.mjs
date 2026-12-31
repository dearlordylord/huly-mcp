import { Clock, Effect } from "effect"

export const monotonicNanos = () => Effect.runSync(Clock.monotonicTimeNanos)
export const receiveTimed = async (receive, observe, now = monotonicNanos) => {
  const started = now()
  try {
    const response = await receive()
    const text = await response.text()
    observe({ elapsedNanos: String(now() - started), status: response.status, received: true })
    return { response, text }
  } catch (error) {
    observe({ elapsedNanos: String(now() - started), received: false })
    throw error
  }
}
