<script setup lang="ts">
import { computed } from 'vue'
import { dateLabel } from '../api/forum'
import { reasons } from '../api/community'
import type { AdminReport } from '../api/admin'

const props = defineProps<{ row: AdminReport }>()
const reason = computed(() => Object.hasOwn(reasons, props.row.reason_code)
  ? reasons[props.row.reason_code as keyof typeof reasons] : props.row.reason_code)
</script>

<template>
  <span class="report-summary">
    <span><strong>{{ row.target_type === 'post' ? '帖子' : '评论' }} #{{ row.target_id }}</strong> · {{ reason }}</span>
    <span class="report-excerpt">{{ row.target_excerpt || '暂无内容摘要' }}</span>
    <span v-if="row.reason_detail" class="report-excerpt">补充说明：{{ row.reason_detail }}</span>
    <small>{{ dateLabel(row.created_at) }}</small>
  </span>
</template>
