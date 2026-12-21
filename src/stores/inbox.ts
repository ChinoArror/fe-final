import { onScopeDispose, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useSession } from './session'
import { asFailure } from '../api/client'
import { markRead, unreadCounts, type MarkRead, type Category } from '../api/community'

export type CommentHint = {
  postId: number
  excerpt?: string
  author?: string
  createdAt?: string
}

const empty = () => ({ total: 0, like: 0, reply: 0, system: 0 })
export const useInbox = defineStore('inbox', () => {
  const session = useSession()
  const counts = ref(empty())
  const error = ref('')
  const marking = ref(false)
  const pendingComment = ref<CommentHint>()
  let controller: AbortController | undefined

  async function refresh(force = false) {
    if (session.guest || controller && !force) return
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    error.value = ''
    try {
      const result = await session.call(auth => unreadCounts(auth), signal)
      if (!signal.aborted) counts.value = result
    } catch (err) {
      if (!signal.aborted) error.value = asFailure(err).message
    } finally {
      if (!signal.aborted) controller = undefined
    }
  }
  async function mark(data: MarkRead, type: Category) {
    if (marking.value || session.guest) return false
    marking.value = true
    const version = session.version
    try {
      const result = await session.call(auth => markRead(data, auth))
      if (version !== session.version) return false
      if (!data.type && !data.ids) counts.value = empty()
      else {
        counts.value[type] = Math.max(0, counts.value[type] - result.updated_count)
        counts.value.total = Math.max(0, counts.value.total - result.updated_count)
      }
      void refresh(true)
      return true
    } finally {
      if (version === session.version) marking.value = false
    }
  }
  watch(() => session.version, () => {
    controller?.abort()
    controller = undefined
    counts.value = empty()
    error.value = ''
    marking.value = false
    pendingComment.value = undefined
    void refresh()
  }, { immediate: true, flush: 'sync' })
  const visible = () => { if (!document.hidden) void refresh() }
  document.addEventListener('visibilitychange', visible)
  onScopeDispose(() => {
    controller?.abort()
    document.removeEventListener('visibilitychange', visible)
  })
  return { counts, marking, error, pendingComment, refresh, mark }
})
