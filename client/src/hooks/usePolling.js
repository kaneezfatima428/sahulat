import { useCallback, useEffect, useRef } from 'react'

export default function usePolling(fetchFn, intervalMs = 4000, enabled = true) {
  const fetchRef = useRef(fetchFn)
  const inFlightRef = useRef(false)
  const controllerRef = useRef(null)
  const queuedRefreshRef = useRef(false)

  fetchRef.current = fetchFn

  const run = useCallback(async (force = false, initial = false) => {
    if (!enabled && !force) return
    if (inFlightRef.current) {
      if (force) queuedRefreshRef.current = true
      return
    }
    if (!force && document.visibilityState !== 'visible') return

    inFlightRef.current = true
    const controller = new AbortController()
    controllerRef.current = controller
    try {
      await fetchRef.current({
        signal: controller.signal,
        isInitial: initial,
        isManual: force && !initial
      })
    } catch {
      // Background refresh failures must not produce repeated user-facing errors.
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
        inFlightRef.current = false
        if (queuedRefreshRef.current) {
          queuedRefreshRef.current = false
          run(true)
        }
      }
    }
  }, [enabled])

  const refresh = useCallback(() => run(true), [run])

  useEffect(() => {
    if (!enabled) return undefined
    run(true, true)
    const timer = window.setInterval(() => run(), intervalMs)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') run()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      controllerRef.current?.abort()
      controllerRef.current = null
      inFlightRef.current = false
      queuedRefreshRef.current = false
    }
  }, [enabled, fetchFn, intervalMs, run])

  return refresh
}
