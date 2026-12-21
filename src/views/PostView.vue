<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getPost, removePost, type Reason, type Detail } from '../api/forum'
import { asFailure } from '../api/client'
import { useSession } from '../stores/session'
import { useForum } from '../stores/forum'
import { useInbox } from '../stores/inbox'
import { useLatestRequest } from '../composables/useLatestRequest'
import BackLink from '../components/BackLink.vue'
import DeleteDialog from '../components/DeleteDialog.vue'
import CommentSection from '../components/CommentSection.vue'
import ImageViewer from '../components/ImageViewer.vue'
import StatePanel from '../components/StatePanel.vue'
import PostCard from '../components/PostCard.vue'
import PostActions from '../components/PostActions.vue'
import { postTarget, useModeration } from '../stores/moderation'

const session = useSession()
const mod = useModeration()
const forum = useForum()
const inbox = useInbox()
const router = useRouter()
const route = useRoute()
const id = Number(route.params.id)
const post = ref<Detail>()
const initialVersion = session.version
const removing = ref(false)
const { result, run } = useLatestRequest(signal =>
  session.call(auth => getPost(id, auth), signal), () => session.version)
watch(result, async state => {
  if (state.status === 'success') {
    post.value = state.data
    forum.sync(state.data)
    await nextTick()
    if (route.hash === '#comments' && session.version === initialVersion && inbox.pendingComment?.postId !== id) {
      document.getElementById('comments')?.focus()
    }
  } else if (state.status === 'error' && state.error.code === 40401) {
    post.value = undefined
    forum.invalidate()
  }
})
function dismiss() { removing.value = false }
function flags(result: { is_locked: boolean; is_pinned: boolean }) {
  if (!post.value) return
  post.value.is_pinned = result.is_pinned
  post.value.status = result.is_locked ? 'locked' : 'normal'
}
function updatePost(changes: Partial<Pick<Detail, 'comment_count' | 'status'>>) {
  if (!post.value) return
  Object.assign(post.value, changes)
  forum.sync(post.value)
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
async function remove(params?: Reason) {
  const item = post.value
  if (!forum.active || !item?.permissions.can_delete || (!item.is_author && session.identity !== 'admin')) return
  try {
    await session.call(auth => removePost(id, params, auth))
    dismiss()
    mod.changed([postTarget(id)])
    session.message = '帖子已删除。'
    if (route.name !== 'post' || Number(route.params.id) !== id) return
    post.value = undefined
    const back = history.state?.back
    if (back && ['discover', 'me', 'review'].includes(String(router.resolve(back).name))) router.back()
    else await router.replace('/')
  } catch (err) {
    const failure = asFailure(err)
    if (failure.code === 40401) { dismiss(); void run() }
    else if (failure.code === 40302) {
      dismiss()
      item.permissions.can_delete = false
      session.message = failure.message
    } else throw err
  }
}
</script>

<template>
  <BackLink />
  <template v-if="post && post.status !== 'deleted'">
    <PostCard :post="post" full @edit="edit" @remove="removing = true">
      <ImageViewer v-if="post.images.length" :images="post.images" :initial="Number(route.query.image)" />
    </PostCard>
    <PostActions v-if="mod.admin" :post="post" detail @changed="flags" />
    <p v-if="post.status === 'locked'" class="notice">帖子已锁定，仍可阅读，暂时不能点赞、收藏或评论。</p>
    <CommentSection :post="post" @update="updatePost" />
    <DeleteDialog v-if="removing" title="删除帖子" :mine="post.is_author" :submit="remove" @close="dismiss">
      <p>确定删除《{{ post.title }}》吗？帖子将不再公开，删除后无法恢复。</p>
      <p v-if="mod.admin">将处理该内容的全部待处理举报。</p>
    </DeleteDialog>
  </template>
  <StatePanel v-else-if="post || result.status === 'error' && result.error.code === 40401" title="帖子已删除或不存在">
    <RouterLink class="text-link" to="/">返回发现</RouterLink>
  </StatePanel>
  <StatePanel v-else-if="result.status === 'error'" kind="error" title="无法加载帖子" :detail="result.error.message">
    <button class="primary" @click="run()">重试</button>
  </StatePanel>
  <StatePanel v-else kind="loading" title="正在加载帖子…" />
</template>
