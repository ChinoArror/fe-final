<script setup lang="ts">
import TickBox from './TickBox.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Flag, ListChecks, LockKeyhole, Pin, Trash2, Unlock } from '@lucide/vue'
import { batchPosts, type AdminPost, type BatchAction } from '../api/admin'
import { dateLabel, type Reason } from '../api/forum'
import { useModeration, postTarget, queueLink } from '../stores/moderation'
import { useSession } from '../stores/session'
import PostActions from './PostActions.vue'
import DecisionDialog from './DecisionDialog.vue'
import DeleteDialog from './DeleteDialog.vue'

const props = defineProps<{ rows: AdminPost[]; loaded: boolean; scopeKey: string }>()
const mod = useModeration()
const session = useSession()
const selecting = ref(false)
const selected = ref<number[]>([])
const failures = ref<Awaited<ReturnType<typeof batchPosts>>['failed']>([])
const action = ref<BatchAction>()
const retry = ref<BatchAction>()
const labels = { lock: '锁定', unlock: '解锁', delete: '删除' }
function valid(row: AdminPost, kind?: BatchAction) {
  if (row.status === 'deleted') return false
  if (failures.value.some(item => item.id === row.id && [40302, 40401].includes(item.code))) return false
  if (kind === 'delete') return row.permissions.can_delete
  if (kind) return row.permissions.can_lock && (kind === 'lock' ? row.status !== 'locked' : row.status === 'locked')
  return row.permissions.can_lock || row.permissions.can_delete
}
const available = computed(() => props.rows.filter(row => valid(row, retry.value)).map(row => row.id))
const all = computed(() => !!available.value.length && available.value.every(id => selected.value.includes(id)))
function eligible(kind: BatchAction) {
  return props.rows.filter(row => selected.value.includes(row.id) && valid(row, kind)).map(row => row.id)
}
function reset(notify = false) {
  if (notify && selected.value.length) session.message = '已清空上一页的选择。'
  selected.value = []
  failures.value = []
  action.value = retry.value = undefined
  selecting.value = false
}
watch(() => props.scopeKey, () => reset(true))
onBeforeUnmount(() => reset(true))
watch(() => props.rows, () => {
  if (props.loaded) selected.value = selected.value.filter(id => available.value.includes(id))
})
async function submit(reason?: Reason) {
  const kind = action.value
  if (!kind || !mod.admin || !props.loaded) return
  const ids = eligible(kind)
  const pending = props.rows.filter(row => row.pending_report_count > 0 && ids.includes(row.id))
  const result = await session.call(auth => batchPosts(ids, kind, reason, auth))
  const failed = new Set(result.failed.map(item => item.id))
  const success = ids.filter(id => !failed.has(id))
  selected.value = ids.filter(id => failed.has(id))
  failures.value = result.failed
  retry.value = failed.size ? kind : undefined
  if (!failed.size) reset()
  session.message = '已' + labels[kind] + ' ' + result.success_count + ' 篇，失败 ' + failed.size + ' 篇。'
  const verify = pending.filter(row => success.includes(row.id)).map(row => postTarget(row.id))
  mod.changed(kind === 'unlock' ? [] : verify, kind !== 'unlock' && success.length > 0)
}
</script>

<template>
  <div class="mod-tools review-tools">
    <RouterLink class="text-link" :to="queueLink()">
      <Flag :size="17" />举报队列<template v-if="mod.total !== undefined"> · 待处理 {{ mod.total }}</template>
    </RouterLink>
    <button v-if="!selecting" class="secondary" :disabled="!available.length" @click="selecting = true">
      <ListChecks :size="18" />批量操作
    </button>
    <label v-else-if="!retry">
      <TickBox><input type="checkbox" :checked="all" :indeterminate="!!selected.length && !all"
        @change="selected = all ? [] : available.slice(0, 100)" /></TickBox>全选本页
    </label>
  </div>
  <div v-if="failures.length" class="batch-result" role="status">
    <strong>{{ failures.length }} 篇未能{{ retry && labels[retry] }}</strong>
    <p v-for="item in failures" :key="item.id">帖子 #{{ item.id }} · {{ item.message }}</p>
    <p v-if="loaded && !selected.length">当前页没有可重试的失败项，请重新核对帖子状态。</p>
  </div>
  <article v-for="row in rows" :key="row.id" class="review-row">
    <label v-if="selecting && available.includes(row.id) && (!retry || failures.some(f => f.id === row.id))">
      <TickBox><input v-model="selected" type="checkbox" :value="row.id" :aria-label="'选择帖子 ' + row.title"
        :disabled="!selected.includes(row.id) && selected.length >= 100" /></TickBox>
    </label>
    <div>
      <div class="review-meta">
        <span># {{ row.board.name }}</span><span>{{ row.author.nickname }}</span><time>{{ dateLabel(row.created_at) }}</time>
        <span v-if="row.status === 'deleted'">已删除</span>
        <template v-else>
          <span v-if="row.is_pinned"><Pin :size="14" />置顶</span>
          <span v-if="row.status === 'locked'"><LockKeyhole :size="14" />已锁定</span>
        </template>
      </div>
      <h2><span v-if="row.status === 'deleted'">{{ row.title }}</span>
        <RouterLink v-else :to="{ name: 'post', params: { id: row.id } }">{{ row.title }}</RouterLink>
      </h2>
      <p v-if="row.summary" class="report-excerpt">{{ row.summary }}</p>
      <div class="review-foot">
        <small>举报 {{ row.report_count }}</small>
        <RouterLink v-if="row.pending_report_count" class="text-link" :to="queueLink(postTarget(row.id))">
          待处理 {{ row.pending_report_count }}
        </RouterLink>
        <small v-else>待处理 0</small>
        <PostActions v-if="!selecting" :post="row" />
      </div>
    </div>
  </article>
  <div v-if="selecting" class="batch-bar">
    <strong>已选 {{ selected.length }} 篇</strong>
    <template v-for="(label, kind) in labels" :key="kind">
      <button v-if="!retry || retry === kind" :disabled="!loaded || !eligible(kind).length"
        :class="kind === 'delete' ? 'error' : 'text-link'" @click="action = kind">
        <component :is="kind === 'delete' ? Trash2 : kind === 'lock' ? LockKeyhole : Unlock" :size="16" />
        {{ retry ? '重试' : '' }}{{ label }} {{ eligible(kind).length }}
      </button>
    </template>
    <button class="secondary" @click="reset()">取消</button>
  </div>
  <DeleteDialog v-if="action === 'delete'" title="批量删除帖子" :mine="false" :submit="submit" @close="action = undefined">
    <p>将删除 {{ eligible(action).length }} 篇帖子并处理对应的全部待处理举报。删除后无法恢复。</p>
    <p>帖子编号 {{ eligible(action).join('、') }}</p>
  </DeleteDialog>
  <DecisionDialog v-else-if="action" :title="'批量' + labels[action]" :confirm="'确认' + labels[action]"
    :submit="() => submit()" @close="action = undefined">
    <p>已选 {{ selected.length }} 篇，将{{ labels[action] }}其中符合条件的 {{ eligible(action).length }} 篇。</p>
    <p v-if="action === 'lock'">将处理这些帖子的全部待处理举报。</p>
  </DecisionDialog>
</template>
