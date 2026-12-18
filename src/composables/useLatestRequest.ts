import { onScopeDispose, shallowRef, watch, type WatchSource } from 'vue'
import { asFailure, type RequestFailure } from '../api/client'

type Result<T> =
  | { status: 'idle' | 'loading' }
  | { status: 'success', data: T }
  | { status: 'error', error: RequestFailure }

// Instantiate per resource. Private queries must include the session version in their key.
export function useLatestRequest<T>(load: (signal: AbortSignal) => Promise<T>, key?: WatchSource) {
  const result = shallowRef<Result<T>>({ status: 'idle' })
  let active: AbortController | undefined

  function cancel() {
    active?.abort()
    active = undefined
    result.value = { status: 'idle' }
  }

  async function run() {
    active?.abort()
    const current = new AbortController()
    active = current
    result.value = { status: 'loading' }
    try {
      const data = await load(current.signal)
      if (active === current) result.value = { status: 'success', data }
    } catch (error) {
      if (active !== current) return
      const failure = asFailure(error)
      result.value = failure.kind === 'cancelled'
        ? { status: 'idle' } : { status: 'error', error: failure }
    } finally {
      if (active === current) active = undefined
    }
  }

  if (key) watch(key, cancel, { flush: 'sync' })
  onScopeDispose(cancel)
  return { result, run, cancel }
}
