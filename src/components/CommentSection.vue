<script setup lang="ts">
import TickBox from './TickBox.vue'
import { computed, nextTick, onScopeDispose, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ChevronDown, ChevronUp, Maximize2, Minimize2, X } from '@lucide/vue'
import { useSession } from '../stores/session'
import { useInbox } from '../stores/inbox'
import { useModeration } from '../stores/moderation'
import { asFailure } from '../api/client'
import { createComment, deleteComment, lengthOf, likeComment,
  type CommentInput, type CommentRow, type Detail, type Reason } from '../api/forum'
import { appendReply, remaining, useDiscussion, visibleReplies, type Thread } from '../composables/useDiscussion'
import CommentItem from './CommentItem.vue'
import DeleteDialog from './DeleteDialog.vue'
import Pager from './Pager.vue'
import StatePanel from './StatePanel.vue'
import '../styles/comments.css'

const props = defineProps<{ post: Detail }>()
const emit = defineEmits<{ update: [changes: Partial<Pick<Detail, 'comment_count' | 'status'>>] }>()
const session = useSession()
const inbox = useInbox()
const mod = useModeration()
const { page, more, total, last, threads, busy, error, load, locate, locateHint, expand, collapse, removeReply } = useDiscussion(props.post.id)
const restricted = computed(() => session.identity === 'banned' || props.post.status !== 'normal')
const content = ref('')
const anonymous = ref(false)
const editor = ref<HTMLTextAreaElement>()
const measure = ref<HTMLElement>()
const expanded = ref(false)
const scrollable = ref(false)
function fitEditor() {
  const el = measure.value
  if (!el || !editor.value) return
  editor.value.style.height = el.offsetHeight + 'px'
  scrollable.value = el.scrollHeight > el.clientHeight
}
watch(measure, (el, _, cleanup) => {
  if (!el) return
  const observer = new ResizeObserver(fitEditor)
  observer.observe(el)
  cleanup(() => observer.disconnect())
}, { flush: 'post' })
watch([content, expanded], fitEditor, { flush: 'post' })
function toggleEditor() {
  expanded.value = !expanded.value
  editor.value?.focus({ preventScroll: true })
}
const writing = ref(false)
const warning = ref('')
const likes = ref(new Set<number>())
const fresh = ref<number>()
const published = ref<number>()
type Selection = { thread: Thread; row: CommentRow }
const target = ref<Selection>()
const removing = ref<Selection>()
const stale = ref(false)
const life = new AbortController()
const route = useRoute()
let located = ''
let consumedHint: typeof inbox.pendingComment
const finding = ref(false)
let search: AbortController | undefined
const continueLookup = ref<() => void>()
const spotlight = ref<number>()
let clearSpotlight: ReturnType<typeof setTimeout>
function cancelLookup(event?: Event) {
  if (event?.target instanceof Element && event.target.closest('.lookup-more')) return
  search?.abort()
  continueLookup.value = undefined
  finding.value = false
}
async function revealComment(id: number, signal?: AbortSignal) {
  spotlight.value = undefined
  await nextTick()
  if (signal?.aborted) return
  focusRow(id, 'center', true)
  spotlight.value = id
  clearTimeout(clearSpotlight)
  clearSpotlight = setTimeout(() => { spotlight.value = undefined }, 2350)
}
watch([() => route.hash, () => inbox.pendingComment, busy, error, () => route.query.inbox], async ([hash, hint, loading, failure, inboxOpen], _, cleanup) => {
  if (inboxOpen) { located = ''; return }
  const matchHash = /^#comment-\d+$/.test(hash)
  const matchHint = !matchHash && hint?.postId === props.post.id && hint !== consumedHint ? hint : undefined
  if (!matchHash && !matchHint) {
    if (!matchHash) located = ''
    return
  }
  if (loading || failure) return
  if (matchHash && located === hash) return
  search = new AbortController()
  const { signal } = search
  cleanup(cancelLookup)
  if (matchHash) {
    const id = Number(hash.slice(9))
    if (!Number.isSafeInteger(id)) return
    located = hash
    const lookup = locate(id, signal)
    async function findById() {
      if (signal.aborted) return
      continueLookup.value = undefined
      try {
        if (!document.getElementById('comment-' + id)) {
          finding.value = true
          const step = await lookup.next()
          if (signal.aborted) return
          if (!step.done) {
            continueLookup.value = findById
            await nextTick()
            if (!signal.aborted) document.querySelector<HTMLElement>('.lookup-more')?.focus()
            return
          }
          if (!step.value) {
            document.getElementById('comments')?.focus()
            session.message = '未找到这条评论，可能已被删除。'
            return
          }
        }
        finding.value = false
        if (signal.aborted || route.hash !== hash) return
        await revealComment(id, signal)
      } catch {
        if (!signal.aborted) session.message = '未能定位这条评论，请稍后重试。'
      } finally {
        if (!signal.aborted) finding.value = false
      }
    }
    await findById()
    return
  }
  if (!matchHint) return
  consumedHint = matchHint
  const lookup = locateHint(matchHint, signal)
  async function findByHint() {
    if (signal.aborted) return
    continueLookup.value = undefined
    let paused = false
    try {
      finding.value = true
      const step = await lookup.next()
      if (signal.aborted) return
      if (!step.done) {
        paused = true
        continueLookup.value = findByHint
        await nextTick()
        if (!signal.aborted) document.querySelector<HTMLElement>('.lookup-more')?.focus()
        return
      }
      finding.value = false
      if (step.value > 0) {
        await revealComment(step.value, signal)
      } else {
        const el = document.getElementById('comments')
        el?.focus({ preventScroll: true })
        const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
        el?.scrollIntoView({ block: 'start', behavior })
      }
    } catch {
      if (!signal.aborted) session.message = '未能定位这条评论，请稍后重试。'
    } finally {
      if (!signal.aborted && !paused) {
        finding.value = false
        if (inbox.pendingComment === matchHint) inbox.pendingComment = undefined
      }
    }
  }
  await findByHint()
}, { immediate: true, flush: 'post' })
let timer: ReturnType<typeof setTimeout>
onScopeDispose(() => {
  life.abort()
  clearTimeout(clearSpotlight)
  cancelLookup()
  clearTimeout(timer)
})
function reset() {
  expanded.value = false
  target.value = undefined
  stale.value = false
  warning.value = ''
  anonymous.value = false
  content.value = ''
}
watch(() => session.version, () => {
  reset()
  removing.value = undefined
  published.value = fresh.value = undefined
  writing.value = false
  likes.value.clear()
}, { flush: 'sync' })

function select(thread?: Thread, row?: CommentRow) {
  if (session.guest) return session.askLogin()
  if (writing.value || restricted.value) return
  target.value = thread && row ? { thread, row } : undefined
  stale.value = false
  warning.value = ''
  anonymous.value = false
  editor.value?.focus()
}
function invalidateTarget() {
  stale.value = true
  warning.value = '回复对象已失效，请重新选择，或取消回复后再发顶层评论。'
}
function validate() {
  if (stale.value) return false
  warning.value = !content.value.trim() ? '请输入评论内容。' :
    lengthOf(content.value) > 500 ? '评论最多 500 字。' : ''
  return !warning.value
}
function focusRow(id: number, block: ScrollLogicalPosition = 'nearest', smooth = false) {
  const el = document.getElementById('comment-' + id)
  if (!el) return
  el.focus({ preventScroll: true })
  const behavior: ScrollBehavior = smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto'
  el.scrollIntoView({ block, behavior })
}
async function changePage(n: number, locate?: number) {
  if (writing.value || busy.value) return
  if (target.value) invalidateTarget()
  await load(n)
  await nextTick()
  if (locate && threads.value.some(t => t.root.id === locate)) {
    focusRow(locate)
    published.value = undefined
  } else {
    document.getElementById('comments')?.scrollIntoView()
    if (locate && !error.value) session.message = '当前页未找到这条评论，请刷新后查看。'
  }
}
function highlight(id: number) {
  fresh.value = id
  clearTimeout(timer)
  timer = setTimeout(() => { fresh.value = undefined }, 300)
}
async function submit() {
  if (session.guest) return session.askLogin()
  if (writing.value || restricted.value || busy.value || error.value) return
  if (!validate()) return editor.value?.focus()
  const to = target.value
  const data: CommentInput = { content: content.value, is_anonymous: anonymous.value }
  if (to) {
    const current = threads.value.find(thread => thread.root.id === to.thread.root.id)
    if (!current) return invalidateTarget()
    to.thread = current
    data.parent_id = to.thread.root.id
    if (to.row.id !== data.parent_id) data.reply_to_comment_id = to.row.id
  }
  const version = session.version
  writing.value = true
  try {
    const result = await session.call(auth => createComment(props.post.id, data, auth), life.signal)
    if (version !== session.version) return
    emit('update', { comment_count: result.comment_count })
    reset()
    const row = result.comment
    if (to) {
      appendReply(to.thread, row)
      highlight(row.id)
    } else {
      total.value++
      if (page.value < last.value) {
        more.value = true
        published.value = row.id
      } else {
        await load()
        if (version !== session.version) return
        if (!threads.value.some(t => t.root.id === row.id)) published.value = row.id
        highlight(row.id)
      }
    }
    session.message = to ? '回复已发布。' : '评论已发布。'
    await nextTick()
    if (fresh.value === row.id) focusRow(row.id)
  } catch (err) {
    if (version !== session.version) return
    const failure = asFailure(err)
    if (failure.code === 40304) emit('update', { status: 'locked' })
    if (to && (failure.code === 40401 || failure.code === 40001 && !failure.fields.has('content'))) {
      invalidateTarget()
      await load()
    } else {
      warning.value = failure.kind === 'timeout' ? '提交结果未确认，请先查看评论，避免重复发布。'
        : failure.fields.get('content') ?? failure.message
    }
  } finally {
    if (version === session.version) writing.value = false
  }
}
async function like(row: CommentRow) {
  if (session.guest) return session.askLogin()
  if (restricted.value || likes.value.has(row.id)) return
  const version = session.version
  likes.value.add(row.id)
  const previous = { is_liked: row.is_liked, like_count: row.like_count }
  row.is_liked = !row.is_liked
  row.like_count = Math.max(0, row.like_count + (row.is_liked ? 1 : -1))
  try {
    const result = await session.call(auth => likeComment(row.id, row.is_liked, auth), life.signal)
    if (version === session.version) Object.assign(row, result)
  } catch (err) {
    if (version !== session.version) return
    Object.assign(row, previous)
    const failure = asFailure(err)
    if (failure.code === 40304) emit('update', { status: 'locked' })
    session.message = failure.message
  } finally {
    if (version === session.version) likes.value.delete(row.id)
  }
}
async function remove(params?: Reason) {
  const selection = removing.value
  if (!selection || session.guest || session.identity === 'banned' || !selection.row.permissions?.can_delete) return
  const { thread, row } = selection
  const root = row.id === thread.root.id
  const version = session.version
  try {
    const result = await session.call(auth => deleteComment(row.id, params, auth), life.signal)
    if (version !== session.version) return
    emit('update', { comment_count: result.comment_count })
    if (mod.admin) mod.changed([{ target_type: 'comment', target_id: row.id }])
    if (target.value && (target.value.row.id === row.id || root && target.value.thread.root.id === row.id)) invalidateTarget()
    if (published.value === row.id) published.value = undefined
    if (root) await load()
    else removeReply(thread, row.id)
    if (version === session.version) session.message = `已删除 ${result.deleted_count} 条评论。`
  } catch (err) {
    if (version !== session.version) return
    const failure = asFailure(err)
    if (failure.code !== 40401 && failure.code !== 40302) throw err
    session.message = failure.message
    if (target.value) invalidateTarget()
    await load()
  }
}
</script>

<template>
  <section id="comments" class="discussion" tabindex="-1" @pointerdown.capture="cancelLookup" @keydown.capture="cancelLookup" aria-labelledby="comments-title">
    <h2 id="comments-title">全部评论 <span>{{ post.comment_count ?? '—' }}</span></h2>
    <p v-if="session.identity === 'banned'" class="hint">账号已封禁，仍可阅读评论。</p>
    <button v-if="session.guest && !restricted" class="guest-comment" @click="session.askLogin()">
      <span>登录后参与讨论</span><span class="text-link">登录</span>
    </button>
    <form v-else-if="!session.guest && (!restricted || content)" class="comment-editor" @submit.prevent="submit">
      <div v-if="target" class="replying">
        <span>回复 @{{ target.row.author.nickname }}</span>
        <button type="button" class="icon-button" :disabled="writing" aria-label="取消回复" @click="select()"><X /></button>
      </div>
      <div class="comment-input" :class="{ expanded, scrollable }">
        <span ref="measure" aria-hidden="true">{{ content }}&#8203;</span>
        <textarea id="comment-body" ref="editor" v-model="content" rows="1" name="comment" :readonly="writing || restricted"
          :placeholder="target ? '写下你的回复…' : '写下你的评论…'" :aria-label="target ? '回复内容' : '评论内容'"
          :aria-invalid="!!warning" :aria-describedby="warning ? 'comment-warning' : 'comment-size'"
          @input="!stale && (warning = '')" @blur="content && validate()" @keydown.esc="expanded && !$event.isComposing && toggleEditor()" />
        <button type="button" class="icon-button resize-comment" aria-controls="comment-body"
          :aria-expanded="expanded" :aria-label="expanded ? '收起输入框' : '展开输入框'" @click="toggleEditor">
          <Minimize2 v-if="expanded" /><Maximize2 v-else />
        </button>
      </div>
      <div class="comment-tools">
        <label><TickBox><input v-model="anonymous" type="checkbox" role="switch" :disabled="writing || restricted" /></TickBox>匿名{{ target ? '回复' : '评论' }}</label>
        <small id="comment-size" :class="{ error: lengthOf(content) > 500 }">{{ lengthOf(content) }}/500</small>
        <button class="primary" :disabled="writing || restricted || stale || busy || !!error">
          {{ writing ? '发布中…' : target ? '发布回复' : '发布评论' }}
        </button>
      </div>
      <small class="comment-keys">Enter 发布，Shift+Enter 换行</small>
      <small v-if="anonymous">公开显示匿名昵称，管理员审核时可查看账号。</small>
      <p v-if="warning" id="comment-warning" class="error" role="alert">{{ warning }}</p>
    </form>
    <button v-if="published" class="text-link" @click="changePage(last, published)">查看刚发布的评论</button>
    <p v-if="finding" role="status">正在定位评论…</p>
    <button v-if="continueLookup" class="text-link lookup-more" @click="continueLookup">评论较多，继续查找</button>
    <StatePanel v-if="busy" kind="loading" title="正在加载评论…" />
    <StatePanel v-else-if="error" kind="error" title="评论加载失败" :detail="error">
      <button class="text-link" @click="load()">重新加载</button>
    </StatePanel>
    <p v-else-if="!threads.length" class="no-comments hint">还没有评论</p>
    <template v-else>
      <div v-for="thread in threads" :key="thread.root.id" class="comment-thread">
        <template v-for="row in [thread.root, ...visibleReplies(thread)]" :key="row.id">
          <CommentItem :row="row" :restricted="restricted" :writing="writing" :pending="likes.has(row.id)"
            :fresh="fresh === row.id" :class="{ nested: row.id !== thread.root.id, spotlight: spotlight === row.id }"
            @like="like(row)" @reply="select(thread, row)" @remove="removing = { thread, row }" />
        </template>
        <div v-if="thread.next || thread.replies.length > 3 || thread.recent.length" class="thread-tools nested">
          <button v-if="thread.next || !thread.expanded" class="text-link" :disabled="thread.busy"
            :aria-expanded="thread.expanded" @click="expand(thread)">
            <ChevronDown :size="16" />{{ thread.busy ? '加载中…' : thread.error ? '重试' :
              remaining(thread) ? '展开其余 ' + remaining(thread) + ' 条回复' : '查看更多回复' }}
          </button>
          <button v-if="thread.expanded" class="text-link" @click="collapse(thread)"><ChevronUp :size="16" />收起回复</button>
          <small v-if="thread.error" class="error" role="alert">{{ thread.error }}</small>
        </div>
        <CommentItem v-for="row in thread.recent" :key="row.id" class="nested" :class="{ spotlight: spotlight === row.id }" :row="row" :fresh="fresh === row.id"
          :restricted="restricted" :writing="writing" :pending="likes.has(row.id)"
          @like="like(row)" @reply="select(thread, row)" @remove="removing = { thread, row }" />
      </div>
      <Pager v-if="more || page > 1" :page="page" :more="more" @change="changePage($event)" />
    </template>
    <DeleteDialog v-if="removing" title="删除评论" :mine="removing.row.is_author" :submit="remove" @close="removing = undefined">
      <p class="comment-excerpt">{{ removing.row.content }}</p>
      <p v-if="mod.admin">将处理该内容的全部待处理举报。</p>
      <p>确定删除这条评论吗？<template v-if="removing.row.id === removing.thread.root.id">
        该楼下的 {{ removing.thread.count }} 条回复也会一起删除。</template>删除后无法恢复。</p>
    </DeleteDialog>
  </section>
</template>
