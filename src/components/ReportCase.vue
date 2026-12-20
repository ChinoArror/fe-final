<script setup lang="ts">
import { ref } from 'vue'
import { useSession } from '../stores/session'
import { asFailure } from '../api/client'
import { useModeration } from '../stores/moderation'
import { resolveReport, type AdminReport } from '../api/admin'
import { dateLabel, deleteComment, getPost, type Reason } from '../api/forum'
import { useLatestRequest } from '../composables/useLatestRequest'
import BaseDialog from './BaseDialog.vue'
import DecisionDialog from './DecisionDialog.vue'
import DeleteDialog from './DeleteDialog.vue'
import PostActions from './PostActions.vue'
import ReportSummary from './ReportSummary.vue'
import RevealButton from './RevealButton.vue'

const props = defineProps<{ row: AdminReport }>()
const emit = defineEmits<{ close: [] }>()
const session = useSession()
const mod = useModeration()
const mode = ref<'delete' | 'handled' | 'rejected'>()
const historyLabels: Record<string, string> = {
  lock: '锁定帖子', delete: '删除内容', handled: '标记已处理', rejected: '驳回举报',
  lock_post: '锁定帖子', delete_post: '删除帖子', delete_comment: '删除评论',
}
const target = { target_type: props.row.target_type, target_id: props.row.target_id }
const isPost = target.target_type === 'post'
const postId = isPost ? target.target_id : props.row.post_id
const { result, run } = useLatestRequest(signal => session.call(auth => getPost(target.target_id, auth), signal),
  () => session.version)
if (isPost && props.row.status === 'pending') void run()

async function resolve(note?: string) {
  const status = mode.value
  if (!mod.admin || !status || status === 'delete') return
  try {
    const result = await session.call(auth => resolveReport(props.row.id, status, note, auth))
    session.message = result.updated_count ? '已处理 ' + result.updated_count + ' 条举报。' : '该目标没有可处理的举报，已请求刷新。'
  } catch (err) {
    if (asFailure(err).code !== 40401) throw err
    session.message = '举报已处理或不存在，正在刷新队列。'
  }
  mod.changed([target])
}
async function remove(reason?: Reason) {
  if (!reason || !mod.admin || isPost) return
  try {
    const result = await session.call(auth => deleteComment(target.target_id, reason, auth))
    session.message = '已删除 ' + result.deleted_count + ' 条评论，原帖剩余 ' + result.comment_count + ' 条。'
  } catch (err) {
    if (asFailure(err).code !== 40401) throw err
    session.message = '评论已删除或不存在，正在刷新队列。'
  }
  mod.changed([target])
}
</script>

<template>
  <BaseDialog v-if="mod.admin" class="report-case" drawer :title="'举报 #' + row.id" @close="emit('close')">
    <div class="stack">
      <ReportSummary :row="row" />
      <p>举报人：{{ row.reporter?.nickname || '未提供' }}</p>
      <RouterLink v-if="postId && !(isPost && result.status === 'error' && result.error.code === 40401)"
        class="text-link" :to="{ name: 'post', params: { id: postId }, hash: isPost ? '' : '#comment-' + target.target_id }">
        {{ isPost ? '查看原帖' : '在原帖查看评论' }}
      </RouterLink>
      <template v-if="row.status === 'pending'">
        <template v-if="isPost">
          <template v-if="result.status === 'success'">
            <small v-if="result.data.status === 'locked'">帖子已锁定</small>
            <PostActions :post="result.data" queue />
          </template>
          <p v-else-if="result.status === 'error'" class="error">{{ result.error.message }}
            <button v-if="result.error.code !== 40401" class="text-link" @click="run()">重新获取帖子</button>
          </p>
          <p v-else role="status">正在核对帖子状态…</p>
        </template>
        <div v-else class="mod-actions">
          <RevealButton :target="target" :excerpt="row.target_excerpt || ''" unknown @gone="emit('close'); mod.refresh(true)" />
          <button class="error" @click="mode = 'delete'">删除评论</button>
        </div>
        <div class="actions">
          <button class="secondary" @click="mode = 'rejected'">驳回举报</button>
          <button class="primary" @click="mode = 'handled'">标记已处理</button>
        </div>
      </template>
      <template v-else>
        <strong>{{ row.status === 'rejected' ? '已驳回' : '已处理' }}</strong>
        <p v-if="row.handle_action && Object.hasOwn(historyLabels, row.handle_action)">处理方式：{{ historyLabels[row.handle_action] }}</p>
        <small v-if="row.handled_at">{{ dateLabel(row.handled_at) }}</small>
        <p v-if="row.handle_note">处理备注：{{ row.handle_note }}</p>
      </template>
    </div>
    <DeleteDialog v-if="mode === 'delete'" :mine="false" title="删除评论" :submit="remove" @close="mode = undefined">
      <p>将处理该内容的全部待处理举报。如果删除的是顶层评论，楼内回复也会一起删除。删除后无法恢复。</p>
    </DeleteDialog>
    <DecisionDialog v-else-if="mode" :title="mode === 'handled' ? '标记已处理' : '驳回举报'"
      :confirm="mode === 'handled' ? '确认处理' : '确认驳回'" note="审核意见" :submit="resolve" @close="mode = undefined"
      :suggestion="mode === 'handled' ? '已核实举报内容，并按社区规范处理。' : '经核查，现有信息不足以认定违规，驳回举报。'">
      <p>将处理该内容的全部待处理举报。同一目标的所有待办均会{{ mode === 'handled' ? '标记为已处理' : '被驳回' }}。</p>
    </DecisionDialog>
  </BaseDialog>
</template>
