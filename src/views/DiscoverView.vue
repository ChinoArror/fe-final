<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { Hash, Plus, Trash2, X } from '@lucide/vue'
import BoardPicker from '../components/BoardPicker.vue'
import { preview } from '../app/catalog'
import { useSession } from '../stores/session'
import { useForum } from '../stores/forum'
import { listPosts } from '../api/forum'
import { apiConfigured } from '../api/client'
import { useLatestRequest } from '../composables/useLatestRequest'
import PostCard from '../components/PostCard.vue'
import StatePanel from '../components/StatePanel.vue'
import BoardDialog from '../components/BoardDialog.vue'
import type { Board } from '../domain/forum'
import Pager from '../components/Pager.vue'

const route = useRoute()
const router = useRouter()
const session = useSession()
const forum = useForum()
const dialog = ref(false)
const removing = ref<Board>()
const intro = ref(false)
const configured = preview || apiConfigured
const query = computed(() => typeof route.query.keyword === 'string' ? route.query.keyword.trim() : '')
const selected = computed(() => Number(route.query.board_id) || 0)
const page = computed(() => {
  const value = Number(route.query.page)
  return Number.isSafeInteger(value) && value > 0 ? value : 1
})
const streamEl = ref<HTMLElement>()
function calcPageSize() {
  const mobile = window.innerWidth <= 699
  if (mobile) {
    const count = Math.floor((window.innerHeight - 270) / 225)
    return Math.max(1, Math.min(10, count))
  }
  const gap = 14
  const cardSlot = 204 + gap
  const pagerReserve = 52 + gap
  let available: number
  if (streamEl.value && streamEl.value.clientHeight > 0) {
    let chrome = 0
    for (const selector of ['.stream-head', '.preview-note', '.query', '.error']) {
      const el = streamEl.value.querySelector<HTMLElement>(`:scope > ${selector}`)
      if (el && el.offsetHeight > 0) chrome += el.offsetHeight + gap
    }
    available = streamEl.value.clientHeight - chrome - pagerReserve
  } else {
    const narrow = window.innerWidth <= 979
    const reserved = 178 + (narrow ? 58 : 0) + (query.value ? 84 : 0) + (preview ? 30 : 0)
    available = window.innerHeight - reserved
  }
  const count = Math.floor((available + gap) / cardSlot)
  return Math.max(1, Math.min(10, count))
}
const pageSize = ref(calcPageSize())
function syncPageSize() {
  const next = calcPageSize()
  if (next !== pageSize.value) pageSize.value = next
}
let resizeTimer: ReturnType<typeof setTimeout>
function onResize() {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(syncPageSize, 120)
}
window.addEventListener('resize', onResize)
let streamObserver: ResizeObserver | undefined
onMounted(() => {
  syncPageSize()
  if (streamEl.value && window.ResizeObserver) {
    streamObserver = new ResizeObserver(onResize)
    streamObserver.observe(streamEl.value)
  }
})
watch(query, () => { void nextTick(syncPageSize) })
const current = computed(() => forum.boards.find(b => b.id === selected.value))
const key = computed(() => JSON.stringify([session.version, selected.value, query.value, page.value, pageSize.value]))
let position = history.state?.position
function remember() {
  const top = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0
  const cards = Array.from(document.querySelectorAll<HTMLElement>('.discover [data-post]'))
  const index = cards.findIndex(el => el.getBoundingClientRect().bottom > top)
  if (index < 0) return
  if (forum.pageKey !== key.value) return
  forum.remember(position, { key: key.value, id: cards[index]!.dataset.post!, index, offset: cards[index]!.getBoundingClientRect().top })
}
onBeforeRouteLeave(remember)
onBeforeRouteUpdate(remember)
const visible = computed(() => forum.pageKey === key.value ? forum.page : undefined)
const totalPages = computed(() =>
  visible.value ? Math.max(1, Math.ceil(visible.value.total / visible.value.page_size)) : 1,
)
const invalid = computed(() => forum.boardsReady && !forum.boardError && selected.value && !current.value)
const target = (board: number,n = 1) => ({
  name: 'discover', query: { board_id: board || undefined, keyword: query.value || undefined, page: n > 1 ? n : undefined},
})
const { result, run } = useLatestRequest(async signal => {
  const currentPage = page.value
  const params: Record<string, string | number> = { page: currentPage, page_size: pageSize.value }
  if (selected.value) params.board_id = selected.value
  if (query.value) params.keyword = query.value
  const data = await session.call(auth => listPosts(params, auth), signal)
  if (data.page !== currentPage || (data.has_more && !data.list.length)) throw new Error('Invalid feed page')
  return data
}, key)

function restore() {
  const entry = position
  const anchor = forum.takeAnchor(entry, key.value)
  if (!anchor) return false
  void nextTick(() => {
    if (route.name !== 'discover' || entry !== history.state?.position) return
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.discover [data-post]'))
    const card = cards.find(el => el.dataset.post === anchor.id) ?? cards[Math.min(anchor.index, cards.length - 1)]
    if (card) window.scrollBy(0, card.getBoundingClientRect().top - anchor.offset)
  })
  return true
}

let timer: ReturnType<typeof setTimeout>
if (configured && !forum.loading) void forum.refreshBoards()
watch([key, () => session.returning], () => {
  position = history.state?.position
  intro.value = false
  if (!configured || session.returning || route.name !== 'discover' || session.guest && query.value) return
  if (visible.value && restore()) return
  void run()
}, { immediate: true })
watch(result, state => {
  if (state.status !== 'success' || route.name !== 'discover') return
  const data = state.data
  if (page.value > 1 && !data.list.length) {
  const last = Math.max(1, Math.ceil(data.total / data.page_size))
  void router.replace(target(selected.value, Math.min(page.value - 1, last)))
  return
}
  forum.pageKey = key.value
  forum.page = data
  restore()
  if (!session.seenFeed && data.list.length) {
    session.seenFeed = true
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    intro.value = true
    timer = setTimeout(() => { intro.value = false }, 350)
  }
  
}, { flush: 'sync' })
onScopeDispose(() => {clearTimeout(timer)
  clearTimeout(resizeTimer)
  window.removeEventListener('resize', onResize)
  streamObserver?.disconnect()
})

function open(board?: Board) {
  if (session.guest) return session.askLogin()
  if (!forum.active) { session.message = '账号已封禁，不能创建板块。'; return }
  removing.value = board
  dialog.value = true
}
function saved(board?: Board) {
  dialog.value = false
  const next = board?.id ?? (selected.value === removing.value?.id ? 0 : selected.value)
  if (next === selected.value) { void run() }
  else void router.push(target(next))
}
</script>

<template>
  <div class="discover" :class="{ searching: query }">
    <div ref="streamEl" class="stream" :class="{ intro }">
      <div class="stream-head">
        <h1>{{ query ? '搜索' : '发现' }}</h1>
        <BoardPicker all :value="selected" @select="router.push(target($event))" />
        <button class="icon-button" aria-label="创建板块" @click="open()"><Plus /></button>
        <button v-if="current && session.identity === 'admin'" class="icon-button" aria-label="删除当前板块"
          @click="open(current)"><Trash2 /></button>
      </div>
      <p v-if="preview" class="preview-note">本地预览 · 帖子和账号只保存在当前浏览器，未连接论坛服务器</p>
      <div v-if="query" class="query">
        <div>
          <small>搜索结果<span v-if="visible"> · {{ visible.total }} 篇帖子</span></small>
          <h2>{{ query }}</h2>
        </div>
        <RouterLink :to="{ name: 'discover', query: { board_id: selected || undefined } }" aria-label="清空搜索"><X :size="16" />清空搜索</RouterLink>
      </div>
      <div v-if="forum.boardError" role="alert" class="error">
        {{ forum.boardError }} <button class="text-link" @click="forum.refreshBoards">重新加载板块</button>
      </div>
      <StatePanel v-if="!configured" title="论坛服务尚未配置" />
      <StatePanel v-else-if="invalid" title="该板块不存在或已删除">
        <RouterLink class="text-link" :to="target(0)">查看全部板块</RouterLink>
      </StatePanel>
      <StatePanel v-else-if=" result.status === 'error'" kind="error" title="帖子加载失败" :detail="result.error.message">
        <button class="primary" @click="run()">重试</button>
      </StatePanel>
      <StatePanel v-else-if="!visible" kind="loading" title="正在加载帖子…" />
      <StatePanel v-else-if="!visible.list.length"
        :title="(current ? current.name + ' · ' : '') + (query ? '没有匹配的帖子' : '还没有帖子')">
        <RouterLink v-if="query" class="text-link" :to="{ query: { board_id: selected || undefined } }">清空搜索</RouterLink>
        <RouterLink v-else-if="session.identity !== 'banned'" class="text-link" :to="{ name: 'new', query: { board_id: selected || undefined } }">发布第一篇帖子</RouterLink>
        <RouterLink v-if="selected" class="text-link" :to="target(0)">查看全部板块</RouterLink>
      </StatePanel>
      <template v-else>
        <PostCard v-for="post in visible.list" :key="post.id" :post="post" />
        <Pager
            v-if="page > 1 || visible.has_more"
            :page="page"
            :more="visible.has_more"
            :pages="totalPages"
            @change="router.push(target(selected, $event))"
        />
      </template>
    </div>
    <aside class="boards surface" aria-labelledby="board-title">
      <h2 id="board-title">板块列表</h2>
      <div v-for="board in [{ id: 0, name: '全部板块' }, ...forum.boards]" :key="board.id"
        class="board-row" :class="{ chosen: board.id === selected }">
        <RouterLink :to="target(board.id)" :aria-current="board.id === selected ? 'true' : 'false'">
          <Hash :size="21" />{{ board.name }}
        </RouterLink>
        <button v-if="board.id && session.identity === 'admin'" class="icon-button"
          :aria-label="'删除板块 ' + board.name" @click="open(board)"><Trash2 :size="17" /></button>
      </div>
      <button class="create-board" @click="open()"><Plus :size="19" />创建板块</button>
    </aside>
    <BoardDialog v-if="dialog" :removing="removing" @close="dialog = false" @saved="saved" />
  </div>
</template>
