<script setup lang="ts">
import { ref, useId } from 'vue'
import { lengthOf } from '../api/forum'
import { asFailure } from '../api/client'
import BaseDialog from './BaseDialog.vue'

const props = defineProps<{
  title: string; confirm: string; danger?: boolean; note?: string; required?: boolean
  submit: (note?: string) => Promise<void>
}>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<InstanceType<typeof BaseDialog>>()
const field = ref<HTMLTextAreaElement>()
const noteId = useId()
const text = ref('')
const error = ref('')
const busy = ref(false)
async function save() {
  if (busy.value) return
  if ((props.required && !text.value.trim()) || lengthOf(text.value) > 200) {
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
    <form class="stack" @submit.prevent="save">
      <slot />
      <label v-if="props.note">{{ props.note }}{{ required ? '（必填）' : '（选填）' }}
        <textarea ref="field" v-model="text" :aria-required="required" :readonly="busy" rows="3"
          :aria-invalid="lengthOf(text) > 200 || !!(required && error && !text.trim())"
          :aria-describedby="error ? noteId + '-error' : noteId" @input="error = ''" />
        <small :id="noteId" :class="{ error: lengthOf(text) > 200 }">{{ lengthOf(text) }}/200</small>
      </label>
      <p v-if="error" :id="noteId + '-error'" role="alert" class="error">{{ error }}</p>
      <div class="actions">
        <button type="button" class="secondary" :disabled="busy" @click="dialog?.dismiss()">取消</button>
        <button class="primary" :class="{ danger }" :disabled="busy">{{ busy ? '提交中…' : confirm }}</button>
      </div>
    </form>
  </BaseDialog>
</template>
