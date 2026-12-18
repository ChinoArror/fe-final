<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { createBoard, deleteBoard, lengthOf } from '../api/forum'
import { asFailure } from '../api/client'
import { useSession } from '../stores/session'
import { useForum } from '../stores/forum'
import type { Board } from '../domain/forum'
import BaseDialog from './BaseDialog.vue'

const props = defineProps<{ removing?: Board }>()
const emit = defineEmits<{ close: []; saved: [board?: Board] }>()
const session = useSession()
const forum = useForum()
const name = ref('')
const error = ref('')
const busy = ref(false)
const dialog = ref<InstanceType<typeof BaseDialog>>()
const input = ref<HTMLInputElement>()
const duplicate = ref(false)
const match = computed(() => duplicate.value && forum.boards.find(b => b.name === name.value.trim()))
watch(() => session.version, () => emit('close'))

function validate() {
  const size = lengthOf(name.value.trim())
  if (size < 2 || size > 20) {
    error.value = '板块名称需要 2 至 20 个字。'
    return false
  }
  return true
}
async function submit() {
  if (busy.value) return
  const text = name.value.trim()
  if (!props.removing && !validate()) {
    await nextTick()
    input.value?.focus()
    return
  }
  const version = session.version
  busy.value = true
  try {
    const removing = props.removing
    const created = removing ? await session.call(auth => deleteBoard(removing.id, auth)) :
      await session.call(auth => createBoard(text, auth))
    await forum.refreshBoards()
    if (session.version !== version) return
    forum.invalidate()
    session.message = created ? '板块已创建。' : '板块已删除。'
    emit('saved', created)
  } catch (err) {
    const failure = asFailure(err)
    duplicate.value = failure.code === 40902
    if (duplicate.value && !match.value) void forum.refreshBoards()
    error.value = duplicate.value ? '已有同名板块，请换个名称或选择已有板块。' :
      failure.code === 40903 ? '板块内仍有帖子，无法删除。' : failure.fields.get('name') ?? failure.message
    void nextTick(() => input.value?.focus())
  } finally { busy.value = false }
}
</script>

<template>
  <BaseDialog ref="dialog" :title="removing ? '删除板块' : '创建板块'" :busy="busy" persistent @close="emit('close')">
    <form class="stack" @submit.prevent="submit">
      <p v-if="removing">确定删除「{{ removing.name }}」吗？仅可删除空板块，此操作无法撤销。</p>
      <template v-else>
        <label>板块名称 <small>{{ lengthOf(name.trim()) }}/20</small>
          <input ref="input" v-model="name" placeholder="2 至 20 个字" :readonly="busy"
            :aria-invalid="!!error" :aria-describedby="error ? 'board-error' : undefined"
            @input="error = ''; duplicate = false" @blur="validate" />
        </label>
        <p class="hint">创建后无法改名，只有管理员可以删除空板块。</p>
      </template>
      <p v-if="error" id="board-error" class="error" role="alert">{{ error }}</p>
      <button v-if="match" type="button" class="text-link" @click="match && emit('saved', match)">选择「{{ match.name }}」</button>
      <div class="actions">
        <button type="button" class="secondary" :disabled="busy" @click="dialog?.dismiss()">取消</button>
        <button class="primary" :class="{ danger: removing }" :disabled="busy">
          {{ busy ? '提交中…' : removing ? '确认删除' : '创建并选中' }}
        </button>
      </div>
    </form>
  </BaseDialog>
</template>
