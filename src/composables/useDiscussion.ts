import { computed, onScopeDispose, ref, watch } from 'vue'
import { listComments, listReplies, type CommentRow, type ThreadRow } from '../api/forum'
import { asFailure, RequestFailure } from '../api/client'
import { useSession } from '../stores/session'

function ordered(rows: CommentRow[]) {
  const unique = new Map(rows.map(row => [row.id, row]))
  return [...unique.values()].sort((a, b) =>
    Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id)
}

function makeThread(root: ThreadRow) {
  const replies = ordered(root.replies).slice(0, 3)
  const count = Math.max(root.reply_count ?? 0, replies.length)
  return {
    root, replies, count, expanded: false, busy: false, error: '',
    next: root.has_more_replies || count > replies.length ? 1 : 0,
    recent: [] as CommentRow[],
  }
}
export type Thread = ReturnType<typeof makeThread>

export function visibleReplies(thread: Thread) {
  return thread.expanded ? thread.replies : thread.replies.slice(0, 3)
}
export function remaining(thread: Thread) {
  return Math.max(0, thread.count - visibleReplies(thread).length - thread.recent.length)
}
export function appendReply(thread: Thread, row: CommentRow) {
  if ([...thread.replies, ...thread.recent].some(r => r.id === row.id)) return
  thread.count++
  if (thread.next || (!thread.expanded && thread.replies.length > 3)) {
    thread.recent.push(row)
  } else {
    thread.replies = ordered([...thread.replies, row])
    if (thread.replies.length > 3) thread.expanded = true
  }
}

export function useDiscussion(postId: number) {
  const session = useSession()
  const threads = ref<Thread[]>([])
  const page = ref(1)
  const more = ref(false)
  const total = ref(0)
  const size = ref(20)
  const last = computed(() => Math.max(1, Math.ceil(total.value / size.value)))
  const busy = ref(false)
  const error = ref('')
  let scope = new AbortController()
  const requests = new Map<number, AbortController>()

  function stop(thread: Thread) {
    requests.get(thread.root.id)?.abort()
    requests.delete(thread.root.id)
    thread.busy = false
  }
  function reset() {
    scope.abort()
    for (const thread of threads.value) stop(thread)
  }
  onScopeDispose(reset)

  async function expand(thread: Thread) {
    if (thread.busy) return
    thread.expanded = true
    thread.error = ''
    if (!thread.next) {
      thread.replies = ordered([...thread.replies, ...thread.recent])
      thread.recent = []
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    const id = thread.root.id
    requests.set(id, controller)
    thread.busy = true
    try {
      while (thread.next && !signal.aborted) {
        const n = thread.next
        const data = await session.call(auth => listReplies(id, n, auth), signal)
        if (signal.aborted) return
        if (data.page !== n || data.has_more && (!data.list.length || n >= data.total)) {
          throw new RequestFailure('invalidResponse')
        }
        // Preserve the inline objects so an in-flight like updates the rendered row.
        thread.replies = ordered([...data.list, ...thread.replies])
        const loaded = new Set(thread.replies.map(r => r.id))
        thread.recent = thread.recent.filter(r => !loaded.has(r.id))
        thread.next = data.has_more ? n + 1 : 0
        if (!thread.next) {
          thread.replies = ordered([...thread.replies, ...thread.recent])
          thread.recent = []
        }
        thread.count = Math.max(data.total, thread.replies.length + thread.recent.length)
      }
    } catch (err) {
      if (!signal.aborted) thread.error = asFailure(err).message
    } finally {
      if (!signal.aborted) {
        requests.delete(id)
        thread.busy = false
      }
    }
  }
  function collapse(thread: Thread) {
    stop(thread)
    thread.expanded = false
    thread.error = ''
  }
  function removeReply(thread: Thread, id: number) {
    stop(thread)
    thread.replies = thread.replies.filter(r => r.id !== id)
    thread.recent = thread.recent.filter(r => r.id !== id)
    thread.count = Math.max(0, thread.count - 1)
    // A deletion shifts the following page boundaries.
    if (thread.next) thread.next = thread.count > thread.replies.length + thread.recent.length ? 1 : 0
  }

  let expanded = new Set<number>()
  async function load(n = page.value): Promise<void> {
    if (n !== page.value) expanded.clear()
    else if (threads.value.length) expanded = new Set(threads.value.filter(t => t.expanded).map(t => t.root.id))
    reset()
    scope = new AbortController()
    const { signal } = scope
    threads.value = []
    page.value = n
    busy.value = true
    error.value = ''
    try {
      const data = await session.call(auth => listComments(postId, n, auth), signal)
      if (signal.aborted) return
      total.value = data.total
      size.value = data.page_size
      more.value = data.has_more
      if (!data.list.length && n > 1) return load(Math.min(n - 1, last.value))
      threads.value = data.list.map(makeThread)
      for (const thread of threads.value) {
        if (expanded.has(thread.root.id) && thread.next) void expand(thread)
      }
    } catch (err) {
      if (!signal.aborted) error.value = asFailure(err).message
    } finally {
      if (!signal.aborted) busy.value = false
    }
  }
  watch(() => session.version, () => { void load() }, { flush: 'sync' })
  void load()
  return { page, more, last, total, threads, busy, error, load, expand, collapse, removeReply }
}
