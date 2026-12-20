<script setup lang="ts">
import TickBox from '../components/TickBox.vue'
import { moveTab } from '../composables/useMotion'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { LogOut, Pencil, Trash2 } from '@lucide/vue'
import { dateLabel, deleteComment, personalComments, personalPosts, removePost, type Reason } from '../api/forum'
import { asFailure } from '../api/client'
import { useSession, identityLabels } from '../stores/session'
import { useForum } from '../stores/forum'
import { useModeration } from '../stores/moderation'
import { useLatestRequest } from '../composables/useLatestRequest'
import visitor from '../assets/tenzor.png'
import PostCard from '../components/PostCard.vue'
import Pager from '../components/Pager.vue'
import StatePanel from '../components/StatePanel.vue'
import ProfileDialog from '../components/ProfileDialog.vue'
import DeleteDialog from '../components/DeleteDialog.vue'

const session = useSession()
const forum = useForum()
const mod = useModeration()
const route = useRoute()
const router = useRouter()
const tabs = { posts: '我的帖子', comments: '我的评论', favorites: '我的收藏' }
const empty = { posts: '还没有发布帖子', comments: '还没有顶层评论', favorites: '收藏的帖子会出现在这里' }
type Tab = keyof typeof tabs
const tab = computed<Tab>(() => route.query.tab === 'favorites' || route.query.tab === 'comments' ? route.query.tab : 'posts')
const pages = ref({ posts: 1, favorites: 1, comments: 1 })
const page = computed(() => {
  const value = Number(route.query.page)
  return Number.isSafeInteger(value) && value > 0 ? value : 1
})
const editing = ref(false)
const failed = ref(false)
const hideDeleted = ref(false)
const removing = ref<{ kind: 'post' | 'comment'; id: number; title: string; replies?: number }>()
const denied = ref(new Set<string>())
const controller = new AbortController()
onScopeDispose(() => controller.abort())
watch(() => session.user?.avatar_url, () => { failed.value = false })
async function load(signal: AbortSignal) {
  const kind = tab.value
  const n = page.value
  if (kind === 'comments') return { kind, data: await session.call(auth => personalComments(n, auth), signal) } as const
  return { kind, data: await session.call(auth => personalPosts(kind, n, auth), signal) } as const
}
const records = ref<Awaited<ReturnType<typeof load>>>()
const { result, run } = useLatestRequest(load, () => session.version)
const visible = computed(() => {
  const set = records.value
  if (!set || set.kind === 'comments') return []
  return set.kind === 'posts' && !hideDeleted.value ? set.data.list : set.data.list.filter(p => p.status !== 'deleted')
})
function change(key: Tab, n: number) {
  return { name: 'me', query: { tab: key, page: n > 1 ? n : undefined } }
}
watch(() => session.version, () => {
  editing.value = hideDeleted.value = false
  denied.value.clear()
  pages.value = { posts: 1, favorites: 1, comments: 1 }
})
watch([page, tab, () => session.version], () => {
  removing.value = records.value = undefined
  pages.value[tab.value] = page.value
  if (!session.guest && route.name === 'me') void run()
}, { immediate: true })
watch(result, state => {
  if (state.status !== 'success') return
  const data = state.data.data
  if (page.value > 1 && !data.list.length) {
    const last = Math.ceil(data.total / data.page_size)
    void router.replace(change(tab.value, Math.max(1, Math.min(page.value - 1, last))))
  } else records.value = state.data
})
async function remove(params?: Reason) {
  const target = removing.value
  if (!target || !forum.active) return
  try {
    if (target.kind === 'post') await session.call(auth => removePost(target.id, params, auth), controller.signal)
    else await session.call(auth => deleteComment(target.id, params, auth), controller.signal)
    if (mod.admin) mod.changed([{ target_type: target.kind, target_id: target.id }])
    session.message = target.kind === 'post' ? '帖子已删除。' : '评论已删除。'
  } catch (err) {
    const failure = asFailure(err)
    if (![40302, 40401].includes(failure.code ?? 0)) throw err
    denied.value.add(target.kind + target.id)
    session.message = failure.message
  }
  forum.invalidate()
  if (!controller.signal.aborted && !session.guest) void run()
}
</script>

<template>
  <div v-if="session.user" class="stream">
    <section class="notice person">
      <div class="profile">
        <img class="avatar portrait" :src="!failed && session.user.avatar_url || visitor" alt="" @error="failed = true" />
        <button class="secondary" @click="editing = true"><Pencil :size="16" />编辑资料</button>
        <button class="text-link" @click="session.signOut"><LogOut :size="16" />退出登录</button>
      </div>
      <div class="person-name">
        <h1>{{ session.name }}</h1><small>{{ identityLabels[session.identity] }}</small>
        <RouterLink v-if="session.identity === 'admin'" class="text-link" to="/admin">管理中心</RouterLink>
      </div>
      <p>{{ session.user.bio?.trim() || '这个人很懒，什么都没有写' }}</p>
      <p v-if="session.identity === 'banned'" class="error">{{ session.user.ban_reason || '账号已封禁，仍可编辑资料。' }}</p>
      <nav class="tabs" aria-label="个人记录" @keydown="moveTab">
        <RouterLink v-for="(label, key) in tabs" :key="key" :to="change(key, pages[key])"
          :aria-current-value="tab === key ? 'page' : 'false'" :class="{ chosen: tab === key }">{{ label }}</RouterLink>
      </nav>
    </section>
    <div :key="tab" class="personal-list stream">
      <StatePanel v-if="result.status === 'error'" kind="error" :title="result.error.message">
        <button class="primary" @click="run()">重试</button>
      </StatePanel>
      <StatePanel v-else-if="result.status !== 'success' || !records" kind="loading" title="正在加载…" />
      <StatePanel v-else-if="!records.data.total" :title="empty[tab]">
        <RouterLink v-if="tab === 'posts' && forum.active" class="primary" to="/posts/new">发帖</RouterLink>
        <RouterLink v-else class="text-link" to="/">去发现</RouterLink>
      </StatePanel>
      <template v-else>
        <div class="record-tools">
          <small>共 {{ records.data.total }} 条</small>
          <label v-if="tab === 'posts'"><TickBox><input v-model="hideDeleted" type="checkbox" /></TickBox>只显示未删除帖子（本页）</label>
        </div>
        <template v-if="records.kind === 'comments'">
          <article v-for="row in records.data.list" :key="row.id" class="my-comment surface">
            <template v-if="row.post.is_deleted">
              <small>原帖已删除</small>
              <p>{{ row.content }}</p>
            </template>
            <RouterLink v-else class="comment-link" :to="{ name: 'post', params: { id: row.post.id }, hash: '#comment-' + row.id }">
              <span class="text-link">{{ row.post.title?.trim() ? '原帖：' + row.post.title : '查看原帖' }}</span>
              <p>{{ row.content }}</p>
            </RouterLink>
            <div class="record-tools">
              <small>{{ dateLabel(row.created_at) }}{{ row.is_anonymous ? ' · 匿名发布' : '' }} · {{ row.like_count }} 赞 · {{ row.reply_count }} 回复</small>
              <button v-if="forum.active && !denied.has('comment' + row.id)" class="error"
                @click="removing = { kind: 'comment', id: row.id, title: row.content, replies: row.reply_count }">
                <Trash2 :size="16" />删除
              </button>
            </div>
          </article>
        </template>
        <template v-else>
          <StatePanel v-if="!visible.length" title="本页没有未删除的帖子" detail="可翻页或关闭上方筛选。" />
          <section v-for="post in visible" :key="post.id" class="personal-record">
            <div v-if="post.status === 'deleted'" class="row"><strong>{{ post.title }}</strong><span>已删除</span></div>
            <template v-else>
              <PostCard :post="post" :own="tab === 'posts'" :collection="tab === 'favorites'"
                @unsaved="tab === 'favorites' && run()" />
              <div v-if="tab === 'posts' && forum.active" class="record-actions surface">
                <RouterLink class="text-link" :to="{ name: 'edit', params: { id: post.id } }"><Pencil :size="16" />编辑</RouterLink>
                <button v-if="!denied.has('post' + post.id)" class="error"
                  @click="removing = { kind: 'post', id: post.id, title: post.title }"><Trash2 :size="16" />删除</button>
              </div>
              <small v-if="tab === 'favorites' && post.favorited_at">收藏于 {{ dateLabel(post.favorited_at) }}</small>
            </template>
          </section>
        </template>
        <Pager v-if="page > 1 || records.data.has_more" :page="page" :more="records.data.has_more"
          @change="router.push(change(tab, $event))" />
      </template>
    </div>
    <ProfileDialog v-if="editing" @close="editing = false" @saved="editing = false; run()" />
    <DeleteDialog v-if="removing" mine :title="removing.kind === 'post' ? '删除帖子' : '删除评论'" :submit="remove"
      @close="removing = undefined">
      <p class="report-excerpt">{{ removing.title }}</p>
      <p v-if="removing.replies">同时删除楼下的 {{ removing.replies }} 条回复。</p>
      <p v-if="mod.admin">将处理该内容的全部待处理举报。</p>
      <p>删除后无法恢复，确认删除吗？</p>
    </DeleteDialog>
  </div>
</template>
