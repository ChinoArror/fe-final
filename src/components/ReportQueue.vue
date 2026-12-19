<script setup lang="ts">
import { computed, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, RefreshCw } from '@lucide/vue'
import { listReports, type ReportFilter } from '../api/admin'
import { useLatestRequest } from '../composables/useLatestRequest'
import { useModeration } from '../stores/moderation'
import { useSession } from '../stores/session'
import ReportSummary from './ReportSummary.vue'
import ReportCase from './ReportCase.vue'
import StatePanel from './StatePanel.vue'
import Pager from './Pager.vue'

const router = useRouter()
const route = useRoute()
const mod = useModeration()
const session = useSession()
const labels = { pending: '待处理', handled: '已处理', rejected: '已驳回' }
const number = (value: unknown) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : undefined
const status = computed(() => route.query.status === 'handled' || route.query.status === 'rejected' ? route.query.status : 'pending')
const type = computed(() => route.query.target_type === 'post' || route.query.target_type === 'comment' ? route.query.target_type : undefined)
const id = computed(() => type.value ? number(route.query.target_id) : undefined)
const page = computed(() => number(route.query.page) ?? 1)
const selected = computed(() => number(route.query.report_id))
const { result, run } = useLatestRequest(signal => session.call(auth => listReports({
  page: page.value, target_type: type.value, target_id: id.value, status: status.value,
}, auth), signal), () => session.version)
const current = computed(() => result.value.status === 'success' ?
  result.value.data.list.find(row => row.id === selected.value) : undefined)
function change(filter: Partial<ReportFilter>, n = 1) {
  void router.push({ name: 'review', query: { panel: 'reports', status: status.value, target_type: type.value,
    target_id: id.value, ...filter, page: n > 1 ? n : undefined } })
}
function choose(report_id?: number) {
  void router.replace({ path: route.path, query: { ...route.query, report_id } })
}
watch([status, type, id, page, () => mod.revision], () => {
  if (mod.admin && route.name === 'review' && route.query.panel === 'reports') void run()
}, { immediate: true })
watch(result, async value => {
  if (value.status !== 'success' || route.name !== 'review' || route.query.panel !== 'reports') return
  if (!value.data.list.length && page.value > 1) {
    const last = Math.max(1, Math.ceil(value.data.total / value.data.page_size))
    void router.replace({ path: route.path, query: { ...route.query, page: Math.min(page.value - 1, last), report_id: undefined } })
  } else if (selected.value && !current.value) choose()
  else if (current.value) {
    await nextTick()
    document.getElementById('report-' + selected.value)?.scrollIntoView({ block: 'nearest' })
  }
})
</script>

<template>
  <section aria-label="举报队列">
    <div class="mod-tools">
      <RouterLink class="text-link" to="/admin/posts"><ArrowLeft :size="17" />帖子审查</RouterLink>
      <select aria-label="举报类型" :value="type || ''" @change="change({
        target_type: ($event.target as HTMLSelectElement).value as ReportFilter['target_type'] || undefined, target_id: undefined })">
        <option value="">全部内容</option><option value="post">帖子</option><option value="comment">评论</option>
      </select>
      <select aria-label="举报状态" :value="status"
        @change="change({ status: ($event.target as HTMLSelectElement).value as ReportFilter['status'] })">
        <option v-for="(label, key) in labels" :key="key" :value="key">{{ label }}</option>
      </select>
      <button class="text-link" @click="run(); mod.refresh(true)"><RefreshCw :size="16" />刷新</button>
    </div>
    <div class="mod-tools">
      <h2>举报队列 <small v-if="result.status === 'success'">{{ result.data.total }} 条</small></h2>
      <button v-if="id" class="text-link" @click="change({ target_id: undefined })">
        {{ type === 'post' ? '帖子' : '评论' }} #{{ id }} · 清除筛选
      </button>
    </div>
    <StatePanel v-if="result.status === 'error'" kind="error" :title="result.error.message">
      <button class="primary" @click="run()">重试</button>
    </StatePanel>
    <StatePanel v-else-if="result.status !== 'success'" kind="loading" title="正在加载举报…" />
    <template v-else>
      <StatePanel v-if="!result.data.list.length" :title="'暂无' + labels[status] + '的举报'" />
      <button v-for="row in result.data.list" :id="'report-' + row.id" :key="row.id" class="queue-item"
        aria-haspopup="dialog" @click="choose(row.id)">
        <ReportSummary :row="row" /><span class="text-link">{{ status === 'pending' ? '审查' : '查看' }}</span>
      </button>
      <Pager v-if="page > 1 || result.data.has_more" :more="result.data.has_more" :page="page" @change="change({}, $event)" />
    </template>
    <ReportCase v-if="current" :key="current.id" :row="current" @close="choose()" />
  </section>
</template>
