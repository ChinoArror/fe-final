<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getPost, removePost, lengthOf, type Detail } from '../api/forum'
import { asFailure } from '../api/client'
import { useSession } from '../stores/session'
import { useForum } from '../stores/forum'
import { useLatestRequest } from '../composables/useLatestRequest'
import BackLink from '../components/BackLink.vue'
import BaseDialog from '../components/BaseDialog.vue'
import ImageViewer from '../components/ImageViewer.vue'
import StatePanel from '../components/StatePanel.vue'
import PostCard from '../components/PostCard.vue'

const session = useSession()
const forum = useForum()
const router = useRouter()
const route = useRoute()
const id = Number(route.params.id)
const post = ref<Detail>()
const removing = ref(false)
const reason = ref('')
const note = ref('')
const busy = ref(false)
const error = ref('')
const forceReason = ref(false)
const dialog = ref<InstanceType<typeof BaseDialog>>()
const reasonField = ref<HTMLSelectElement>()
const noteField = ref<HTMLTextAreaElement>()
const reasonError = ref('')
const noteError = ref('')
function checkReason() {
  reasonError.value = reason.value ? '' : '请选择删除原因。'
}
function checkNote() {
  noteError.value = reason.value === 'other' && !note.value.trim() ? '请填写具体原因。'
    : lengthOf(note.value) > 200 ? '说明最多 200 字。' : ''
}
const needsReason = computed(() => session.identity === 'admin' && (!post.value?.is_author || forceReason.value))
const reasons = { porn: '色情低俗', spam: '垃圾广告', abuse: '辱骂攻击', illegal: '违法犯罪',
  misinformation: '时政不实信息', rights: '侵犯权益', other: '其他' }

const { result, run } = useLatestRequest(signal =>
  session.call(auth => getPost(id, auth), signal), () => session.version)
watch(result, async state => {
  if (state.status === 'success') {
    post.value = state.data
    forum.sync(state.data)
    await nextTick()
    if (route.hash === '#comments') document.getElementById('comments')?.focus()
  } else if (state.status === 'error' && state.error.code === 40401) {
    post.value = undefined
    forum.invalidate()
  }
})
function dismiss() {
  reasonError.value = noteError.value = ''
  removing.value = false
  error.value = note.value = reason.value = ''
  forceReason.value = false
}
watch(() => session.version, () => {
  dismiss()
  if (post.value) Object.assign(post.value, { permissions: {}, is_author: false, is_liked: false, is_favorited: false })
  if (!session.returning && (!session.guest || !post.value)) void run()
}, { flush: 'sync' })
watch(() => session.returning, value => {
  if (!value && !session.guest && route.name === 'post' && result.value.status === 'idle') void run()
})
void run()

function edit() {
  forum.editing = post.value
  void router.push({ name: 'edit', params: { id } })
}
async function remove() {
  const item = post.value
  if (busy.value || !forum.active || !item?.permissions.can_delete || (!item.is_author && session.identity !== 'admin')) return
  const text = note.value.trim()
  if (needsReason.value) {
    checkReason()
    checkNote()
    if (reasonError.value || noteError.value) {
      await nextTick()
      ;(reasonError.value ? reasonField.value : noteField.value)?.focus()
      return
    }
  }
  const params = needsReason.value ? { reason_code: reason.value, reason_detail: text || undefined } : undefined
  busy.value = true
  try {
    await session.call(auth => removePost(id, params, auth))
    dismiss()
    forum.invalidate()
    session.message = '帖子已删除。'
    if (route.name !== 'post' || Number(route.params.id) !== id) return
    post.value = undefined
    const back = history.state?.back
    if (back && ['discover', 'me'].includes(String(router.resolve(back).name))) router.back()
    else await router.replace('/')
  } catch (err) {
    const failure = asFailure(err)
    if (failure.code === 40001 && session.identity === 'admin') forceReason.value = true
    if (failure.code === 40401) { dismiss(); void run() }
    else if (failure.code === 40302) {
      dismiss()
      item.permissions.can_delete = false
      session.message = failure.message
    } else error.value = failure.message
  } finally { busy.value = false }
}
</script>

<template>
  <BackLink />
  <template v-if="post && post.status !== 'deleted'">
    <PostCard :post="post" full @edit="edit" @remove="removing = true">
      <ImageViewer v-if="post.images.length" :images="post.images" :initial="Number(route.query.image)" />
    </PostCard>
    <p v-if="post.status === 'locked'" class="notice">帖子已锁定，仍可阅读，暂时不能点赞、收藏或评论。</p>
    <section id="comments" class="notice" tabindex="-1">
      <h2>评论 {{ post.comment_count ?? '' }}</h2>
      <p class="hint">评论区暂未开放。</p>
    </section>
    <BaseDialog v-if="removing" ref="dialog" title="删除帖子" persistent :busy="busy" @close="dismiss">
      <form class="stack" @submit.prevent="remove">
        <p>确定删除《{{ post.title }}》吗？帖子将不再公开，删除后无法恢复。</p>
        <template v-if="needsReason">
          <label>删除原因
            <select ref="reasonField" v-model="reason" :aria-invalid="!!reasonError"
              :aria-describedby="reasonError ? 'reason-error' : undefined" :disabled="busy"
              @blur="checkReason" @change="reasonError = noteError = error = ''">
              <option value="">请选择</option>
              <option v-for="(label, code) in reasons" :key="code" :value="code">{{ label }}</option>
            </select>
            <small v-if="reasonError" id="reason-error" class="error">{{ reasonError }}</small>
          </label>
          <label>说明{{ reason === 'other' ? '（必填）' : '（选填）' }}
            <small>{{ lengthOf(note) }}/200</small>
            <textarea ref="noteField" v-model="note" rows="3" placeholder="最多 200 字" :readonly="busy"
              :aria-invalid="!!noteError" :aria-describedby="noteError ? 'note-error' : undefined"
              @blur="checkNote" @input="noteError = error = ''" />
            <small v-if="noteError" id="note-error" class="error">{{ noteError }}</small>
          </label>
        </template>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div class="actions">
          <button type="button" class="secondary" :disabled="busy" @click="dialog?.dismiss()">取消</button>
          <button class="primary danger" :disabled="busy">{{ busy ? '删除中…' : '确认删除' }}</button>
        </div>
      </form>
    </BaseDialog>
  </template>
  <StatePanel v-else-if="post || result.status === 'error' && result.error.code === 40401" title="帖子已删除或不存在">
    <RouterLink class="text-link" to="/">返回发现</RouterLink>
  </StatePanel>
  <StatePanel v-else-if="result.status === 'error'" kind="error" title="无法加载帖子" :detail="result.error.message">
    <button class="primary" @click="run()">重试</button>
  </StatePanel>
  <StatePanel v-else kind="loading" title="正在加载帖子…" />
</template>
