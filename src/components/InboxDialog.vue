<script setup lang="ts">
import { moveTab } from '../composables/useMotion'
import { computed, nextTick, onScopeDispose, ref, watch } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { queueLink, useModeration } from '../stores/moderation'
import ReportSummary from './ReportSummary.vue'
import { Bell, Bookmark, LockKeyhole, MessageSquare, Pin, ShieldBan, ShieldCheck, ThumbsUp, Trash2 } from '@lucide/vue'
import { categories, category, getNotices, type Category, type Notice } from '../api/community'
import { dateLabel } from '../api/forum'
import { asFailure } from '../api/client'
import { useSession } from '../stores/session'
import { useInbox } from '../stores/inbox'
import { useLatestRequest } from '../composables/useLatestRequest'
import BaseDialog from './BaseDialog.vue'
import Pager from './Pager.vue'
import StatePanel from './StatePanel.vue'

const session = useSession()
const inbox = useInbox()
const mod = useModeration()
const router = useRouter()
const route = useRoute()
const icons = { like: ThumbsUp, reply: MessageSquare, system: Bell }
const actions = { like_post: ThumbsUp, like_comment: ThumbsUp, favorite_post: Bookmark,
  reply_post: MessageSquare, reply_comment: MessageSquare, delete_post: Trash2, delete_comment: Trash2,
  lock_post: LockKeyhole, pin_post: Pin, ban_user: ShieldBan, unban_user: ShieldCheck }
function actionIcon(action: string) {
  return Object.hasOwn(actions, action) ? actions[action as keyof typeof actions] : Bell
}
const active = computed(() => category(route.query.inbox))
const pages = ref({ like: 1, reply: 1, system: 1 })
const offsets = { like: 0, reply: 0, system: 0 }
const seen = new Set<Category>()
const first = ref(false)
const page = computed(() => pages.value[active.value])
const list = ref<HTMLElement>()
const warning = ref('')
const source = computed(() => {
  const query = { ...route.query }
  delete query.inbox
  return { path: route.path, query, hash: route.hash }
})
const pushed = () => history.state?.inboxSource === router.resolve(source.value).fullPath &&
  history.state?.back === history.state?.inboxSource
const { result, run } = useLatestRequest(signal => session.call(auth =>
  getNotices(active.value, page.value, auth), signal), () => session.version)
let disposed = false
onScopeDispose(() => { disposed = true })
watch([active, page], ([key], [previous]) => {
  if (previous && key !== previous) offsets[previous] = list.value?.scrollTop ?? 0
  warning.value = ''
  first.value = !seen.has(key)
  void run()
}, { immediate: true })
watch(result, async state => {
  if (state.status !== 'success') return
  seen.add(active.value)
  await nextTick()
  if (list.value) list.value.scrollTop = offsets[active.value]
})
function close() {
  if (disposed || !route.query.inbox) return
  if (pushed()) router.back()
  else void router.replace(source.value)
}
function select(key: Category) {
  if (active.value === key) return
  void router.replace({ ...source.value, query: { ...route.query, inbox: key },
    state: { inboxSource: pushed() ? history.state.inboxSource : null } })
}
function change(n: number) {
  offsets[active.value] = 0
  pages.value[active.value] = n
}
function destination(row: Notice) {
  const t = row.target
  if (!t?.post_id || t.type === 'account' || t.is_deleted || row.action.startsWith('delete_')) return
  return { name: 'post', params: { id: t.post_id }, hash: t.comment_id ? '#comment-' + t.comment_id : '' }
}
async function navigate(target: RouteLocationRaw) {
  if (pushed()) {
    const { path, query, hash } = router.resolve(target)
    await router.replace({ path, query, hash, state: { inboxSource: null } })
  } else {
    const failure = await router.replace(source.value)
    if (!failure && session.user) await router.push(target)
  }
}
async function read(scope: 'all' | 'category' | Notice) {
  if (inbox.marking) return
  const key = active.value
  const current = result.value
  const row = typeof scope === 'object' ? scope : undefined
  warning.value = ''
  try {
    if (!row?.is_read) {
      const ok = await inbox.mark(row ? { ids: [row.id] } : scope === 'all' ? {} : { type: key }, key)
      if (!ok || disposed) return
      if (current !== result.value) {
        if (scope === 'all' || active.value === key) void run()
        return
      }
      if (current.status === 'success') {
        result.value = { ...current, data: { ...current.data, list: current.data.list.map(item =>
          !row || item.id === row.id ? { ...item, is_read: true } : item) } }
        first.value = false
        offsets[key] = list.value?.scrollTop ?? 0
      }
    }
    const target = row && destination(row)
    if (!target || disposed) return
    await navigate(target)
  } catch (err) {
    if (active.value === key) warning.value = '标记已读失败，请重试。' + asFailure(err).message
  }
}
function actors(row: Notice) {
  const names = row.actors.map(a => a.nickname).join('、')
  const count = row.actor_count ?? row.actors.length
  return count > row.actors.length ? (names ? names + ' 等 ' : '') + count + ' 人' : names
}
void inbox.refresh()
mod.refresh()
</script>

<template>
  <BaseDialog class="inbox" title="消息" @close="close">
    <div class="inbox-body">
      <nav aria-label="消息分类" @keydown="moveTab">
        <button v-for="(label, key) in categories" :key="key" :aria-pressed="key === active"
          :aria-label="label + '，' + inbox.counts[key] + ' 条未读' + (key === 'system' && mod.total ? '，' + mod.total + ' 条待办' : '')" @click="select(key)">
          <component :is="icons[key]" :size="18" />{{ label }}
          <span v-if="inbox.counts[key] || key === 'system' && mod.total" class="badge-group">
            <span v-if="inbox.counts[key]" class="badge">{{ inbox.counts[key] > 99 ? '99+' : inbox.counts[key] }}</span>
            <span v-if="key === 'system' && mod.total" class="badge todo">{{ mod.total > 99 ? '99+' : mod.total }}</span>
          </span>
        </button>
      </nav>
      <section class="inbox-content" :aria-label="categories[active]">
        <header>
          <strong>{{ categories[active] }}</strong>
          <button class="text-link" :disabled="inbox.marking" @click="read('category')">本类已读</button>
          <button class="text-link" :disabled="inbox.marking" @click="read('all')">全部已读</button>
        </header>
        <p v-if="warning" role="alert" class="error">{{ warning }}</p>
        <p v-if="inbox.error" class="hint">未读数更新失败 <button class="text-link" @click="inbox.refresh()">重试</button></p>
        <div ref="list" :key="active" class="inbox-list" :class="{ stagger: first }" tabindex="0">
          <section v-if="mod.admin && active === 'system' && page === 1" class="inbox-queue">
            <div class="mod-tools">
              <strong>待处理举报 {{ mod.total }}</strong>
              <button class="text-link" @click="navigate(queueLink())">查看全部</button>
            </div>
            <p v-if="mod.failed" class="error">获取待办失败 <button class="text-link" @click="mod.refresh()">重试</button></p>
            <p v-else-if="mod.total == null" role="status">正在加载待办…</p>
            <button v-for="row in mod.pending" :key="row.id" class="queue-item" @click="navigate(queueLink(row, row))">
              <ReportSummary :row="row" />
            </button>
          </section>
          <StatePanel v-if="result.status === 'error'" kind="error" :title="result.error.message">
            <button class="primary" @click="run()">重试</button>
          </StatePanel>
          <StatePanel v-else-if="result.status !== 'success'" kind="loading" title="正在加载消息…" />
          <template v-else>
            <StatePanel v-if="!result.data.list.length" :title="'暂无' + categories[active]" />
            <article v-for="item in result.data.list" :key="item.id" class="message-row">
              <button :class="{ unread: !item.is_read }" :aria-disabled="inbox.marking"
                :disabled="item.is_read && !destination(item)" @click="read(item)">
                <component :is="actionIcon(item.action)" :size="20" />
                <span>
                  <span v-if="!item.is_read" class="sr-only">未读</span>
                  <strong v-if="actors(item)">{{ actors(item) }} </strong>{{ item.title }}
                  <small>{{ dateLabel(item.created_at) }}{{ item.target?.is_deleted ? ' · 内容已删除' : '' }}</small>
                </span>
                <span v-if="item.excerpt" class="excerpt">{{ item.excerpt }}</span>
              </button>
              <details v-if="item.reason"><summary>查看原因</summary><p>{{ item.reason }}</p></details>
            </article>
            <Pager v-if="page > 1 || result.data.has_more" :page="page" :more="result.data.has_more" @change="change" />
          </template>
        </div>
      </section>
    </div>
  </BaseDialog>
</template>
