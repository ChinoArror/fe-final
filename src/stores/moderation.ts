import { computed, onScopeDispose, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { listReports, type Target, type AdminReport } from '../api/admin'
import { useForum } from './forum'
import { useSession } from './session'
import { useLatestRequest } from '../composables/useLatestRequest'

export const postTarget = (id: number): Target => ({ target_type: 'post', target_id: id })
export const targetKey = (t: Target) => t.target_type + ':' + t.target_id
export function queueLink(target?: Target, report?: AdminReport) {
  return { name: 'review', query: { panel: 'reports', status: 'pending', target_type: target?.target_type,
    target_id: target?.target_id, report_id: report?.id } }
}

export const useModeration = defineStore('moderation', () => {
  const session = useSession()
  const forum = useForum()
  const admin = computed(() => session.identity === 'admin')
  const revision = ref(0)
  const hidden = ref(new Set<string>())
  const checks = ref(new Map<string, { target: Target; status: 'reading' | 'failed' | 'remaining'; count?: number }>())
  const outstanding = computed(() => [...checks.value.values()].filter(item => item.status !== 'reading'))
  const { result, run, cancel } = useLatestRequest(signal => session.call(auth =>
    listReports({ status: 'pending', page: 1 }, auth), signal), () => session.version)
  const total = ref<number>()
  const pending = ref<AdminReport[]>([])
  const failed = computed(() => result.value.status === 'error')
  watch(result, value => {
    if (value.status === 'success' && admin.value) {
      total.value = value.data.total
      pending.value = value.data.list
    }
  }, { flush: 'sync' })
  function refresh(force = false) {
    if (admin.value && (force || result.value.status !== 'loading')) void run()
  }
  let scope = new AbortController()
  const requests = new Map<string, number>()
  let serial = 0
  // Independent read-back requests. A failed check must never replay the original mutation.
  async function verify(targets: Target[]) {
    if (!admin.value) return
    const signal = scope.signal
    const work = targets.map(({ target_type, target_id }) => {
      const target = { target_type, target_id }
      const key = targetKey(target)
      const n = ++serial
      requests.set(key, n)
      checks.value.set(key, { target, status: 'reading' })
      return { target, key, n }
    })
    async function worker() {
      while (!signal.aborted && work.length) {
        const { target, key, n } = work.shift()!
        if (requests.get(key) !== n) continue
        try {
          const data = await session.call(auth => listReports({ ...target, page: 1, status: 'pending' }, auth), signal)
          if (signal.aborted || requests.get(key) !== n) continue
          if (data.total) checks.value.set(key, { target, status: 'remaining', count: data.total })
          else checks.value.delete(key)
        } catch {
          if (!signal.aborted && requests.get(key) === n) checks.value.set(key, { target, status: 'failed' })
        } finally {
          if (requests.get(key) === n) requests.delete(key)
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, work.length) }, worker))
  }
  function changed(targets: Target[] = [], refreshQueue = targets.length > 0) {
    forum.invalidate()
    if (!admin.value) return
    revision.value++
    if (refreshQueue) refresh(true)
    if (targets.length) void verify(targets)
  }
  function clear() {
    scope.abort()
    scope = new AbortController()
    requests.clear()
    checks.value.clear()
    hidden.value.clear()
    total.value = undefined
    pending.value = []
    cancel()
  }
  // A session rotation updates the user and version in the same tick. Fetch once before render.
  watch([admin, () => session.version], () => { clear(); refresh() }, { immediate: true })
  const visible = () => { if (!document.hidden) refresh() }
  document.addEventListener('visibilitychange', visible)
  onScopeDispose(() => { clear(); document.removeEventListener('visibilitychange', visible) })
  return { admin, revision, pending, total, failed, hidden, outstanding, refresh, changed, verify,
    dismiss: (t: Target) => checks.value.delete(targetKey(t)) }
})
