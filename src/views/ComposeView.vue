<script setup lang="ts">
import TickBox from '../components/TickBox.vue'
import { computed, nextTick, onScopeDispose, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { ArrowLeft, ArrowRight, ImagePlus, Plus, Smile, Trash2, UserRound } from '@lucide/vue'
import { getPost, savePost, lengthOf, type Detail, type PostInput } from '../api/forum'
import { asFailure } from '../api/client'
import { useForum } from '../stores/forum'
import { useSession } from '../stores/session'
import { useDraft } from '../stores/draft'
import { useUploadQueue } from '../composables/useUploadQueue'
import BackLink from '../components/BackLink.vue'
import BoardDialog from '../components/BoardDialog.vue'
import BoardPicker from '../components/BoardPicker.vue'
import BaseDialog from '../components/BaseDialog.vue'
import StatePanel from '../components/StatePanel.vue'
import RecentPostsDialog from '../components/RecentPostsDialog.vue'
import visitor from '../assets/tenzor.png'

const route = useRoute()
const router = useRouter()
const id = Number(route.params.id) || undefined
const session = useSession()
const owner = session.user!.id
const draft = useDraft()
const forum = useForum()
const { items, blocked, warning, add, move, retry, remove } = useUploadQueue()
const ready = ref(false)
const loadError = ref('')
const board = ref(Number(route.query.board_id) || 0)
const title = ref('')
const content = ref('')
const anonymous = ref(false)
const originalAnonymous = ref(false)
const submitting = ref(false)
const denied = ref(false)
const showBoard = ref(false)
const confirmPublic = ref(false)
const emojis = ref(false)
const uncertain = ref(false)
const checking = ref(false)
const avatarFailed = ref(false)
const publicDialog = ref<InstanceType<typeof BaseDialog>>()
const leaveDialog = ref<InstanceType<typeof BaseDialog>>()
const leaving = ref(false)
const hasLocalDraft = ref(false)
let originalPost: Detail | undefined
let finishLeave: ((allow: boolean) => void) | undefined
watch([() => forum.boards, board, () => forum.loading], () => {
  if (forum.boardsReady && !forum.loading && !forum.boardError && !forum.boards.some(b => b.id === board.value)) {
    board.value = 0
  }
})
const form = ref<HTMLFormElement>()
const editor = ref<HTMLTextAreaElement>()
const picker = ref<HTMLInputElement>()
const errors = reactive({ board_id: '', title: '', content: '', form: '' })
const life = new AbortController()
const snapshot = () => JSON.stringify([board.value, title.value, content.value, anonymous.value, items.map(i => i.key)])
const baseline = ref('')
const recovered = ref(false)
const dirty = computed(() => ready.value && (recovered.value || snapshot() !== baseline.value))
watch(dirty, value => { session.unsaved = value })
let done = false
const cannotWrite = computed(() => submitting.value || denied.value || !forum.active || owner !== session.user?.id)

async function init() {
  loadError.value = ''
  if (!forum.loading) void forum.refreshBoards()
  try {
    const memory = draft.saved?.user === owner && draft.saved?.post === id ? draft.saved : undefined
    const local = !memory ? draft.loadLocal(owner, id) : undefined
    if (id) {
      const cached = forum.editing
      forum.editing = undefined
      const post = cached?.id === id ? cached : await session.call(auth => getPost(id, auth), life.signal)
      if (!post.is_author || !post.permissions.can_edit || post.status === 'deleted') {
        loadError.value = '只有拥有编辑权限的作者可以修改这篇帖子。'
        return
      }
      originalPost = post
      board.value = post.board.id
      originalAnonymous.value = anonymous.value = post.is_anonymous
      title.value = post.title
      content.value = post.content
      if (!memory && !local) add(post.images)
    }
    baseline.value = snapshot()
    if (memory) {
      board.value = memory.board
      title.value = memory.title
      content.value = memory.content
      anonymous.value = memory.anonymous
      add(memory.images)
      draft.saved = undefined
      recovered.value = true
      session.message = '已恢复未保存的内容，请核对后提交。'
    } else if (local) {
      board.value = local.board
      title.value = local.title
      content.value = local.content
      anonymous.value = local.anonymous
      add(local.images)
      hasLocalDraft.value = true
      baseline.value = snapshot()
      session.message = '已载入本地草稿。'
    }
    ready.value = true
  } catch (err) { loadError.value = asFailure(err).message }
}
void init()

function clearLocalDraft() {
  draft.clearLocal(owner, id)
  hasLocalDraft.value = false
  recovered.value = false
  while (items.length) remove(items.length - 1)
  if (id && originalPost) {
    board.value = originalPost.board.id
    anonymous.value = originalPost.is_anonymous
    title.value = originalPost.title
    content.value = originalPost.content
    add(originalPost.images)
  } else {
    board.value = Number(route.query.board_id) || 0
    anonymous.value = false
    title.value = ''
    content.value = ''
  }
  errors.board_id = errors.title = errors.content = errors.form = ''
  baseline.value = snapshot()
  session.message = '已清空本地草稿。'
}

function settleLeave(choice: 'stay' | 'discard' | 'save') {
  const resolve = finishLeave
  finishLeave = undefined
  if (choice === 'save') {
    const uploaded = items.filter(item => item.picture).map(item => ({ ...item.picture! }))
    const ok = draft.saveLocal({
      user: owner,
      post: id,
      title: title.value,
      content: content.value,
      board: board.value,
      anonymous: anonymous.value,
      images: uploaded,
    })
    if (ok) {
      hasLocalDraft.value = true
      session.message = uploaded.length < items.length
        ? '草稿已保存到本地（未上传完成的图片未保存）。'
        : '草稿已保存到本地。'
    } else {
      session.message = '本地存储不可用，未能保存草稿。'
    }
  }
  leaving.value = false
  resolve?.(choice !== 'stay')
}

function leave(): boolean | Promise<boolean> {
  if (done) return true
  if (session.guest) {
    if (session.loginOpen && dirty.value) {
      draft.saved = { user: owner, post: id, title: title.value, content: content.value,
        board: board.value, anonymous: anonymous.value,
        images: items.map(item => item.picture ? { ...item.picture } : item.file!) }
    }
    return true
  }
  if (submitting.value || leaving.value) return false
  if (!dirty.value) return true
  leaving.value = true
  return new Promise<boolean>(resolve => { finishLeave = resolve })
}
onBeforeRouteLeave(leave)
onBeforeRouteUpdate((to, from) => to.path === from.path || leave())
function unload(event: BeforeUnloadEvent) {
  if (dirty.value && !done) { event.preventDefault(); event.returnValue = true }
}
window.addEventListener('beforeunload', unload)
onScopeDispose(() => {
  finishLeave?.(false)
  finishLeave = undefined
  session.unsaved = false
  life.abort()
  window.removeEventListener('beforeunload', unload)
})

async function insert(emoji: string) {
  const field = editor.value!
  const caret = field.selectionStart + emoji.length
  content.value = content.value.slice(0, field.selectionStart) + emoji + content.value.slice(field.selectionEnd)
  errors.content = ''
  await nextTick()
  field.focus()
  field.setSelectionRange(caret, caret)
}
function pick() {
  add(Array.from(picker.value!.files ?? []))
  picker.value!.value = ''
}
function validateField(field: 'board_id' | 'title' | 'content') {
  if (field === 'board_id') errors.board_id = forum.boards.some(b => b.id === board.value) ? '' : '请选择有效的板块。'
  if (field === 'title') errors.title = title.value.trim() && lengthOf(title.value) <= 30 ? '' : '标题需要 1 至 30 个字，不能全为空格。'
  if (field === 'content') errors.content = content.value.trim() && lengthOf(content.value) <= 2000 ? '' : '正文需要 1 至 2000 个字，不能全为空格。'
}
function focusError() {
  const first = (['board_id', 'title', 'content'] as const).find(key => errors[key])
  if (first) void nextTick(() => form.value?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus())
  return !first
}
async function submit(confirmed = false) {
  if (cannotWrite.value || blocked.value) return
  for (const field of ['board_id', 'title', 'content'] as const) validateField(field)
  if (!focusError()) return
  if (originalAnonymous.value && !anonymous.value && !confirmed) {
    confirmPublic.value = true
    return
  }
  confirmPublic.value = false
  submitting.value = true
  errors.form = ''
  uncertain.value = false
  const input: PostInput = {
    title: title.value.trim(), content: content.value, board_id: board.value,
    is_anonymous: anonymous.value, images: items.map(item => ({ ...item.picture! })),
  }
  try {
    const post = await session.call(auth => savePost(id, input, auth), life.signal)
    done = true
    draft.clearLocal(owner, id)
    hasLocalDraft.value = false
    forum.invalidate()
    session.message = id ? '修改已保存。' : '发布成功。'
    const back = history.state?.back
    if (id && back && router.resolve(back).path === '/posts/' + id) router.back()
    else await router.replace({ name: 'post', params: { id: post.id } })
  } catch (err) {
    const failure = asFailure(err)
    if (failure.code === 40302) denied.value = true
    if (failure.code === 40401) void forum.refreshBoards()
    uncertain.value = ['timeout', 'network', 'invalidResponse'].includes(failure.kind)
    errors.form = uncertain.value ? '提交结果未确认，请先查看我的帖子，避免重复提交。' : failure.message
    for (const field of ['title', 'content', 'board_id'] as const) errors[field] = failure.fields.get(field) ?? ''
    focusError()
  } finally { submitting.value = false }
}
</script>

<template>
  <div v-if="session.user?.id === owner" class="composer">
    <BackLink />
    <StatePanel v-if="loadError" kind="error" :title="loadError"><button class="primary" @click="init">重试</button></StatePanel>
    <StatePanel v-else-if="!ready" kind="loading" title="正在读取原帖…" />
    <form v-else ref="form" class="stack workspace surface" novalidate @submit.prevent="submit()">
      <div class="composer-head">
        <h1>{{ id ? '编辑帖子' : '发帖' }}</h1>
        <button v-if="hasLocalDraft" type="button" class="text-link" :disabled="cannotWrite" @click="clearLocalDraft">清空草稿</button>
      </div>
      <p v-if="denied || !forum.active" class="error" role="alert">目前无法提交，请在离开前复制需要保留的内容。</p>
      <div class="board-picker">
        <div>板块
          <BoardPicker name="board_id" :value="board" :disabled="cannotWrite" :aria-invalid="!!errors.board_id"
            :aria-describedby="errors.board_id ? 'error-board_id' : undefined" @select="board = $event; errors.board_id = ''" />
        </div>
        <button type="button" class="text-link" :disabled="cannotWrite" @click="showBoard = true"><Plus :size="18" />创建板块</button>
      </div>
      <small v-if="errors.board_id" id="error-board_id" class="error" role="alert">{{ errors.board_id }}</small>
      <div v-if="forum.boardError" class="error">{{ forum.boardError }}
        <button type="button" class="text-link" @click="forum.refreshBoards">重试</button>
      </div>
      <label><span>标题 <small :class="{ error: lengthOf(title) > 30 }">{{ lengthOf(title) }}/30</small></span>
        <input v-model="title" name="title" :readonly="cannotWrite" placeholder="一句话概括你想分享的事"
          :aria-invalid="!!errors.title" :aria-describedby="errors.title ? 'error-title' : undefined" @blur="validateField('title')" @input="errors.title = ''" @keydown.enter="!$event.isComposing && $event.preventDefault()" />
        <small v-if="errors.title" id="error-title" class="error" role="alert">{{ errors.title }}</small>
      </label>
      <label><span>正文 <small :class="{ error: lengthOf(content) > 2000 }">{{ lengthOf(content) }}/2000</small></span>
        <textarea ref="editor" v-model="content" name="content" rows="8" placeholder="写下你的想法…" :readonly="cannotWrite"
          :aria-invalid="!!errors.content" :aria-describedby="errors.content ? 'error-content' : undefined" @blur="validateField('content')" @input="errors.content = ''" />
        <small v-if="errors.content" id="error-content" class="error" role="alert">{{ errors.content }}</small>
      </label>
      <div class="tools">
        <input ref="picker" hidden type="file" accept=".jpg,.jpeg,.png,.gif,.webp" multiple @change="pick" />
        <button type="button" class="text-link" :disabled="cannotWrite" @click="picker?.click()"><ImagePlus :size="20" />添加图片</button>
        <button type="button" class="text-link" :disabled="cannotWrite" :aria-expanded="emojis" @click="emojis = !emojis"><Smile :size="20" />表情</button>
      </div>
      <div v-if="emojis" class="emoji">
        <button v-for="face in ['😊','😂','🥹','🤔','😅','😭','👍','👏','🎉','❤️']" :key="face"
          type="button" :disabled="cannotWrite" @click="insert(face)">{{ face }}</button>
      </div>
      <small>支持 JPG、JPEG、PNG、GIF 和 WebP，每张不超过 5 MB。</small>
      <small v-if="warning" class="error" role="alert">{{ warning }}</small>
      <div v-if="items.length" class="uploads">
        <div v-for="(item, i) in items" :key="item.key">
          <img :key="item.attempt" :src="item.src" :alt="'第 ' + (i + 1) + ' 张图片'"
            @load="item.broken = false" @error="item.broken = true" />
          <small v-if="item.broken || item.error" class="error" role="alert">
            {{ item.broken ? '图片无法加载，请重试或移除后重选。' : item.error }}
            <button type="button" class="text-link" :disabled="cannotWrite" @click="retry(i)">重试</button>
          </small>
          <small v-else-if="!item.picture">{{ item.controller ? '上传中 ' + item.progress + '%' : '等待上传' }}</small>
          <div>
            <button type="button" :disabled="!i || cannotWrite" aria-label="前移" @click="move(i, -1)"><ArrowLeft /></button>
            <button type="button" :disabled="i + 1 === items.length || cannotWrite" aria-label="后移" @click="move(i, 1)"><ArrowRight /></button>
            <button type="button" :disabled="cannotWrite" aria-label="移除图片" @click="remove(i)"><Trash2 /></button>
          </div>
        </div>
      </div>
      <div class="author-preview">
        <span class="avatar" :class="{ anonymous }">
          <UserRound v-if="anonymous" :size="18" />
          <img v-else :src="!avatarFailed && session.user?.avatar_url || visitor" alt="" @error="avatarFailed = true" />
        </span>
        <strong>{{ anonymous ? '匿名用户' : session.name }}</strong>
        <label><TickBox><input v-model="anonymous" type="checkbox" role="switch" :disabled="cannotWrite" /></TickBox>匿名发布</label>
      </div>
      <small v-if="anonymous">公开显示匿名昵称，管理员审核时可查看账号。</small>
      <p v-if="errors.form" class="error" role="alert">{{ errors.form }}</p>
      <button v-if="uncertain" type="button" class="text-link" @click="checking = true">核对我的帖子</button>
      <small v-if="blocked" role="status">请等待上传完成，或重试、移除失败的图片。</small>
      <div class="actions">
        <button class="primary" :disabled="cannotWrite || blocked || !forum.boardsReady">
          {{ submitting ? '提交中…' : id ? '保存修改' : '发布帖子' }}
        </button>
      </div>
    </form>
    <BoardDialog v-if="showBoard" @close="showBoard = false"
      @saved="b => { showBoard = false; if (b) board = b.id; errors.board_id = '' }" />
    <RecentPostsDialog v-if="checking" @close="checking = false" />
    <BaseDialog v-if="confirmPublic" ref="publicDialog" title="改为公开发布？" persistent @close="confirmPublic = false">
      <p>保存后将显示你的昵称和头像。</p>
      <div class="actions">
        <button class="secondary" @click="publicDialog?.dismiss()">取消</button>
        <button class="primary" @click="submit(true)">确认公开</button>
      </div>
    </BaseDialog>
    <BaseDialog v-if="leaving" ref="leaveDialog" title="保存草稿到本地？" persistent @close="settleLeave('stay')">
      <p>当前内容尚未发布，离开前是否将草稿保存到本地？下次打开写稿页会自动载入。</p>
      <small v-if="items.some(item => !item.picture)">未上传完成的图片不会保存到草稿。</small>
      <div class="actions leave-actions">
        <button type="button" class="text-link" @click="leaveDialog?.dismiss()">继续编辑</button>
        <button type="button" class="secondary" @click="settleLeave('discard')">不保存</button>
        <button type="button" class="primary" @click="settleLeave('save')">保存草稿</button>
      </div>
    </BaseDialog>
  </div>
</template>
