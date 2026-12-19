<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, ChevronDown, Hash } from '@lucide/vue'
import { useForum } from '../stores/forum'
import BaseDialog from './BaseDialog.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ value: number; all?: boolean }>()
const emit = defineEmits<{ select: [id: number] }>()
const forum = useForum()
const dialog = ref<InstanceType<typeof BaseDialog>>()
const open = ref(false)
const boards = computed(() => props.all ? [{ id: 0, name: '全部板块' }, ...forum.boards] : forum.boards)
const selected = computed(() => boards.value.find(b => b.id === props.value))
function choose(id: number) {
  emit('select', id)
  dialog.value?.dismiss()
}
</script>

<template>
  <button v-bind="$attrs" type="button" class="board-trigger" aria-haspopup="dialog" :aria-expanded="open"
    :aria-label="'选择板块，' + (selected?.name || '未选择')" @click="open = true">
    <span>{{ selected?.name || '请选择板块' }}</span><ChevronDown :size="18" />
  </button>
  <BaseDialog v-if="open" ref="dialog" title="选择板块" drawer @close="open = false">
    <div class="choices board-choices">
      <button v-for="board in boards" :key="board.id" type="button" :aria-pressed="value === board.id" @click="choose(board.id)">
        <Hash :size="18" />{{ board.name }}<Check v-if="value === board.id" :size="19" />
      </button>
    </div>
    <p v-if="forum.boardError" role="alert">{{ forum.boardError }}
      <button type="button" class="text-link" @click="forum.refreshBoards">重试</button>
    </p>
    <p v-else-if="!forum.boards.length" role="status">{{ forum.loading ? '正在加载…' : '暂无板块，可返回创建。' }}</p>
  </BaseDialog>
</template>
