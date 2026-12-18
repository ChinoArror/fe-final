<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue'
defineProps<{ page: number, more: boolean }>()
defineEmits<{ change: [page: number] }>()
</script>

<template>
  <nav class="pager" aria-label="分页">
    <button aria-label="上一页" :disabled="page <= 1" @click="$emit('change', page - 1)"><ChevronLeft /></button>
    <span>第 {{ page }} 页</span>
    <button aria-label="下一页" :disabled="!more" @click="$emit('change', page + 1)"><ChevronRight /></button>
  </nav>
</template>
