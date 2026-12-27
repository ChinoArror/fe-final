<script setup lang="ts">
import { computed } from 'vue'
import { ChevronLeft, ChevronRight } from '@lucide/vue'

const props = defineProps<{ page: number; more: boolean; pages?: number }>()
defineEmits<{ change: [page: number] }>()

const total = computed(() => props.pages ? Math.max(props.pages, props.page) : 0)
const items = computed<Array<number | '…'>>(() => {
  const max = total.value
  if (max <= 1) return []
  if (max <= 5) return Array.from({ length: max }, (_, i) => i + 1)
  const picks = new Set<number>([1, max, props.page - 1, props.page, props.page + 1])
  if (props.page <= 2) picks.add(3)
  if (props.page >= max - 1) picks.add(max - 2)
  const sorted = [...picks].filter(n => n >= 1 && n <= max).sort((a, b) => a - b)
  const result: Array<number | '…'> = []
  for (const n of sorted) {
    const prev = result[result.length - 1]
    if (typeof prev === 'number') {
      if (n - prev === 2) result.push(prev + 1)
      else if (n - prev > 2) result.push('…')
    }
    result.push(n)
  }
  return result
})
</script>

<template>
  <nav class="pager" aria-label="分页">
    <button type="button" aria-label="上一页" :disabled="page <= 1" @click="$emit('change', page - 1)"><ChevronLeft /></button>
    <template v-if="items.length">
      <template v-for="(item, index) in items" :key="item === '…' ? 'e-' + index : item">
        <button v-if="typeof item === 'number'" type="button" class="page-number"
          :class="{ current: item === page }" :aria-label="'第 ' + item + ' 页'"
          :aria-current="item === page ? 'page' : undefined"
          @click="item !== page && $emit('change', item)">{{ item }}</button>
        <span v-else class="page-ellipsis" aria-hidden="true">…</span>
      </template>
    </template>
    <span v-else>第 {{ page }} 页</span>
    <button type="button" aria-label="下一页" :disabled="!more" @click="$emit('change', page + 1)"><ChevronRight /></button>
  </nav>
</template>
