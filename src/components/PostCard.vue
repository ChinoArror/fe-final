<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref, watch } from 'vue'
import visitor from '../assets/tenzor.png'
import { useRouter } from 'vue-router'
import { Bookmark, Ellipsis, Eye, Flag, LockKeyhole, MessageSquare, ThumbsUp, Trash2, UserRound } from '@lucide/vue'
import { dateLabel, type Post } from '../api/forum'
import { useSession } from '../stores/session'
import { useForum } from '../stores/forum'
import PostMedia from './PostMedia.vue'
import BaseDialog from './BaseDialog.vue'
import ReportDialog from './ReportDialog.vue'

const props = defineProps<{ post: Post; full?: boolean; own?: boolean; collection?: boolean }>()
const emit = defineEmits<{ edit: []; remove: []; unsaved: [] }>()
const router = useRouter()
const session = useSession()
const forum = useForum()
const menu = ref(false)
const more = ref<HTMLButtonElement>()
function closeReport() {
  reporting.value = false
  void nextTick(() => more.value?.focus({ preventScroll: true }))
}
const reporting = ref(false)
const failed = ref(false)
const deleted = computed(() => props.post.status === 'deleted')
const link = computed(() => ({ name: 'post', params: { id: props.post.id } }))
const reactions = [
  { name: 'like', flag: 'is_liked', count: 'like_count', icon: ThumbsUp, label: '点赞' },
  { name: 'favorite', flag: 'is_favorited', count: 'favorite_count', icon: Bookmark, label: '收藏' },
] as const
const bounce = ref(new Set<string>())
const timers = new Map<string, ReturnType<typeof setTimeout>>()
function reset() {
  menu.value = false
  reporting.value = false
  timers.forEach(timer => clearTimeout(timer))
  timers.clear()
  bounce.value.clear()
}
watch(() => session.version, reset)
onScopeDispose(reset)
async function toggle(item: typeof reactions[number]) {
  const post = props.post
  const removing = post[item.flag]
  clearTimeout(timers.get(item.name))
  if (!removing && forum.active && post.status === 'normal'
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    bounce.value.add(item.name)
    timers.set(item.name, setTimeout(() => bounce.value.delete(item.name), 240))
  } else bounce.value.delete(item.name)
  await forum.toggle(post, item.name)
  if (!post[item.flag]) bounce.value.delete(item.name)
  if (removing && item.name === 'favorite' && !post.is_favorited) emit('unsaved')
}
function comments() {
  if (session.guest) return session.askLogin()
  if (props.full) document.getElementById('comments')?.focus()
  else void router.push({ ...link.value, hash: '#comments' })
}
async function copy() {
  try {
    await navigator.clipboard.writeText(new URL(router.resolve(link.value).href, location.href).href)
    session.message = '链接已复制。'
  } catch { session.message = '无法复制，请从详情页的地址栏复制链接。' }
  menu.value = false
}
</script>

<template>
  <article class="post-card surface" :class="{ pinned: post.is_pinned && !deleted, deleted }" :data-post="post.id">
    <header class="post-head">
      <span class="avatar" :class="{ anonymous: post.is_anonymous }">
        <UserRound v-if="post.is_anonymous" :size="18" />
        <img v-else :src="!failed && post.author.avatar_url || visitor" alt="" @error="failed = true" />
      </span>
      <div class="byline">
        <strong>{{ post.author.nickname }}</strong>
        <small v-if="own && post.is_anonymous"> · 匿名发布</small>
        <span>{{ dateLabel(post.created_at) }}</span>
      </div>
      <span v-if="!deleted && post.is_pinned" class="flag"><Flag :size="15" />置顶</span>
      <span v-if="post.status === 'locked'" class="flag locked"><LockKeyhole :size="15" />已锁定</span>
      <span v-if="deleted" class="deleted-label"><Trash2 :size="15" />已删除</span>
      <button v-else ref="more" class="icon-button more-post" aria-label="更多帖子操作" @click="menu = true"><Ellipsis /></button>
    </header>
    <h2 v-if="deleted">{{ post.title }}</h2>
    <h1 v-else-if="full">{{ post.title }}</h1>
    <h2 v-else><RouterLink :to="link">{{ post.title }}</RouterLink></h2>
    <p :class="{ summary: !full }">{{ full ? post.content : post.summary ?? post.content }}</p>
    <slot v-if="full" />
    <PostMedia v-else-if="!deleted" :images="post.images" :post-id="post.id" :total="post.image_count" />
    <footer v-if="deleted">
      <span class="board-tag"># {{ post.board.name }}</span>
      <span><Eye /><span class="sr-only">浏览</span>{{ post.view_count ?? '—' }}</span>
      <span><MessageSquare /><span class="sr-only">评论</span>{{ post.comment_count ?? '—' }}</span>
      <span><ThumbsUp /><span class="sr-only">点赞</span>{{ post.like_count ?? '—' }}</span>
    </footer>
    <footer v-else>
      <RouterLink class="board-tag" :to="{ name: 'discover', query: { board_id: post.board.id } }">
        # {{ post.board.name }}
      </RouterLink>
      <span><Eye /><span class="sr-only">浏览</span>{{ post.view_count ?? '—' }}</span>
      <button @click="comments"><MessageSquare /><span class="sr-only">评论</span>{{ post.comment_count ?? '—' }}</button>
      <button v-for="item in reactions" :key="item.name" :aria-pressed="post[item.flag]"
        :aria-label="(post[item.flag] ? '取消' : '') + item.label + (post[item.count] == null ? '' : '，共 ' + post[item.count])"
        :disabled="forum.pending.has(post.id + ':' + item.name) ||
          collection && item.name === 'favorite' && (!forum.active || post.status !== 'normal')" @click="toggle(item)">
        <component :is="item.icon" :class="{ bounce: bounce.has(item.name) && post[item.flag] }"
          @animationend="bounce.delete(item.name)" />{{ item.name === 'like' || full ? post[item.count] ?? '—' : '' }}
      </button>
    </footer>
    <p v-if="collection && (!forum.active || post.status !== 'normal')" class="hint">
      {{ !forum.active ? '账号已封禁' : '帖子已锁定' }}，暂时无法取消收藏。
    </p>
    <BaseDialog v-if="menu" title="帖子操作" @close="menu = false">
      <div class="choices">
        <button v-if="!full" @click="menu = false; router.push(link)">查看详情</button>
        <button @click="copy">复制链接</button>
        <button v-if="!own && !session.guest && !post.is_author && post.permissions?.can_report"
          @click="menu = false; reporting = true">举报帖子</button>
        <button v-if="full && forum.active && post.is_author && post.permissions?.can_edit"
          @click="menu = false; emit('edit')">编辑帖子</button>
        <button v-if="full && forum.active && (post.is_author || session.identity === 'admin') && post.permissions?.can_delete"
          class="error" @click="menu = false; emit('remove')">删除帖子</button>
      </div>
    </BaseDialog>
    <ReportDialog v-if="reporting" type="post" :id="post.id" :excerpt="post.title" @close="closeReport" />
  </article>
</template>
