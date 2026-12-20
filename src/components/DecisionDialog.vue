<script setup lang="ts">
import { ref } from 'vue'
import ReviewNote from './ReviewNote.vue'
import { lengthOf } from '../api/forum'
import { asFailure } from '../api/client'
import BaseDialog from './BaseDialog.vue'

const props = defineProps<{
  title: string; confirm: string; danger?: boolean; note?: string; suggestion?: string
  submit: (note?: string) => Promise<void>
}>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<InstanceType<typeof BaseDialog>>()
const field = ref<InstanceType<typeof ReviewNote>>()
const text = ref('')
const error = ref('')
const busy = ref(false)
async function save() {
  if (busy.value) return
  if ((props.note && !text.value.trim()) || lengthOf(text.value) > 200) {
    error.value = !text.value.trim() ? '请填写' + props.note + '。' : '最多填写 200 字。'
    field.value?.focus()
    return
  }
  busy.value = true
  try {
    await props.submit(text.value.trim() || undefined)
    emit('close')
  } catch (err) { error.value = asFailure(err).message }
  finally { busy.value = false }
}
</script>

<template>
  <BaseDialog ref="dialog" :title="title" :busy="busy" persistent @close="emit('close')">
    <form class="stack" novalidate @submit.prevent="save">
      <slot />
      <ReviewNote v-if="note" ref="field" v-model="text" :label="note" :busy="busy" :error="error"
        :suggestion="suggestion || '已核实相关情况，按社区规范处理。'" @update:model-value="error = ''" />
      <p v-else-if="error" role="alert" class="error">{{ error }}</p>
      <div class="actions">
        <button type="button" class="secondary" :disabled="busy" @click="dialog?.dismiss()">取消</button>
        <button class="primary" :class="{ danger }" :disabled="busy">{{ busy ? '提交中…' : confirm }}</button>
      </div>
    </form>
  </BaseDialog>
</template>
