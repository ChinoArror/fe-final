import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useSession } from './session'
import { listBoards } from '../api/boards'
import { asFailure } from '../api/client'
import { react, type Page, type Post, type Detail } from '../api/forum'
import type { Board } from '../domain/forum'

export const useForum = defineStore('forum', () => {
  const session = useSession()
  const boards = ref<Board[]>([])
  const boardError = ref('')
  const boardsReady = ref(false)
  const loading = ref(false)
  let controller: AbortController | undefined
  const page = ref<Page>()
  const editing = ref<Detail>()
  const anchors = new Map<number, { key: string, id: string, index: number, offset: number }>()
  function remember(position: number, anchor: { key: string, id: string, index: number, offset: number }) {
    anchors.delete(position)
    anchors.set(position, anchor)
    if (anchors.size > 50) anchors.delete(anchors.keys().next().value!)
  }
  function takeAnchor(position: number, key: string) {
    const anchor = anchors.get(position)
    anchors.delete(position)
    return anchor?.key === key ? anchor : undefined
  }
  const pageKey = ref('')
  const pending = ref(new Set<string>())
  const active = computed(() => !session.guest && session.identity !== 'banned')

  function invalidate() {
    page.value = undefined
    pageKey.value = ''
  }
  watch(() => session.version, () => {
    invalidate()
    editing.value = undefined
    anchors.clear()
    pending.value.clear()
  }, { flush: 'sync' })

  async function refreshBoards() {
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    loading.value = true
    boardError.value = ''
    try {
      const response = await listBoards(signal)
      if (!signal.aborted) {
        boards.value = response
        boardsReady.value = true
      }
    } catch (error) {
      if (!signal.aborted) boardError.value = asFailure(error).message
    } finally {
      if (!signal.aborted) loading.value = false
    }
  }

  function sync(post: Post) {
    const row = page.value?.list.find(item => item.id === post.id)
    if (row) Object.assign(row, {
      is_liked: post.is_liked, is_favorited: post.is_favorited, like_count: post.like_count,
      favorite_count: post.favorite_count, view_count: post.view_count, status: post.status,
      comment_count: post.comment_count,
    })
  }

  async function toggle(post: Post, target: 'like' | 'favorite') {
    if (session.guest) return session.askLogin()
    if (!active.value || post.status !== 'normal') {
      session.message = active.value ? '帖子已锁定，暂时不能互动。' : '账号已封禁，暂时不能互动。'
      return
    }
    const key = post.id + ':' + target
    if (pending.value.has(key)) return
    pending.value.add(key)
    const version = session.version
    const flag = target === 'like' ? 'is_liked' : 'is_favorited'
    const count = target === 'like' ? 'like_count' : 'favorite_count'
    const before = post[flag]
    const total = post[count]
    post[flag] = !before
    if (total !== undefined) post[count] = Math.max(0, total + (before ? -1 : 1))
    sync(post)
    try {
      const data = await session.call(auth => react(post.id, target, !before, auth))
      if (version === session.version) Object.assign(post, data)
    } catch (error) {
      post[count] = total
      if (version !== session.version) return
      post[flag] = before
      const failure = asFailure(error)
      if (failure.code === 40304) post.status = 'locked'
      if (failure.code === 40401) invalidate()
      session.message = failure.message
    } finally {
      if (version === session.version) {
        sync(post)
        pending.value.delete(key)
      }
    }
  }

  return { page, pageKey, editing, remember, takeAnchor, pending, boards, boardsReady, loading, boardError, active,
    invalidate, refreshBoards, sync, toggle }
})
