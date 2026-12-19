<script setup lang="ts">
import { ref } from 'vue'
import { LockKeyhole, LockKeyholeOpen, Pin, PinOff, Trash2 } from '@lucide/vue'
import { setFlags } from '../api/admin'
import { removePost, type Reason, type Post } from '../api/forum'
import { useSession } from '../stores/session'
import { useModeration, postTarget } from '../stores/moderation'
import DecisionDialog from './DecisionDialog.vue'
import DeleteDialog from './DeleteDialog.vue'
import RevealButton from './RevealButton.vue'

const props = defineProps<{ post: Post; queue?: boolean; detail?: boolean }>()
const emit = defineEmits<{ changed: [flags: { is_pinned: boolean; is_locked: boolean }] }>()
const session = useSession()
const mod = useModeration()
const mode = ref<'lock' | 'unlock' | 'pin' | 'unpin' | 'delete'>()
const labels = { lock: '锁定', unlock: '解锁', pin: '置顶', unpin: '取消置顶' }
async function update() {
  const action = mode.value
  if (!action || action === 'delete' || !mod.admin) return
  const { id } = props.post
  const result = await session.call(auth => setFlags(id, action === 'lock' || action === 'unlock'
    ? { is_locked: action === 'lock' } : { is_pinned: action === 'pin' }, auth))
  emit('changed', result)
  mod.changed(action === 'lock' ? [postTarget(id)] : [])
  session.message = '已' + labels[action] + '帖子。'
}
async function remove(reason?: Reason) {
  if (!mod.admin || !reason) return
  const { id } = props.post
  await session.call(auth => removePost(id, reason, auth))
  mod.changed([postTarget(id)])
  session.message = '帖子已删除。'
}
</script>

<template>
  <div v-if="mod.admin && post.status !== 'deleted'" class="mod-actions">
    <button v-if="!queue && post.permissions.can_pin" class="text-link" @click="mode = post.is_pinned ? 'unpin' : 'pin'">
      <component :is="post.is_pinned ? PinOff : Pin" :size="16" />{{ post.is_pinned ? '取消置顶' : '置顶' }}
    </button>
    <button v-if="post.permissions.can_lock && (!queue || post.status !== 'locked')" class="text-link"
      @click="mode = post.status === 'locked' ? 'unlock' : 'lock'">
      <component :is="post.status === 'locked' ? LockKeyholeOpen : LockKeyhole" :size="16" />
      {{ post.status === 'locked' ? '解锁' : '锁定' }}
    </button>
    <RevealButton v-if="post.is_anonymous && post.permissions.can_reveal" :target="postTarget(post.id)" :excerpt="post.title" />
    <button v-if="!detail && post.permissions.can_delete" class="error" @click="mode = 'delete'">
      <Trash2 :size="16" />删除帖子
    </button>
    <DeleteDialog v-if="mode === 'delete'" title="删除帖子" :mine="false" :submit="remove" @close="mode = undefined">
      <p>确定删除《{{ post.title }}》吗？删除后无法恢复，将处理该内容的全部待处理举报。</p>
    </DeleteDialog>
    <DecisionDialog v-else-if="mode" :title="labels[mode] + '帖子'" :confirm="'确认' + labels[mode]"
      :submit="update" @close="mode = undefined">
      <p>确定{{ labels[mode] }}《{{ post.title }}》吗？</p>
      <p v-if="mode === 'lock'">锁定后仍可阅读和举报，无法继续互动。将处理该内容的全部待处理举报。</p>
    </DecisionDialog>
  </div>
</template>
