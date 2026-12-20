<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { lengthOf, type Reason } from '../api/forum'
import { asFailure } from '../api/client'
import { useSession } from '../stores/session'
import { reasons } from '../api/community'
import BaseDialog from './BaseDialog.vue'
import ReviewNote from './ReviewNote.vue'
import MenuSelect from './MenuSelect.vue'

const props = defineProps<{ title: string; mine: boolean; submit: (params?: Reason) => Promise<void> }>()
const emit = defineEmits<{ close: [] }>()
const session = useSession()
const reason = ref('')
const note = ref('')
const busy = ref(false)
const error = ref('')
const forceReason = ref(false)
const dialog = ref<InstanceType<typeof BaseDialog>>()
const reasonField = ref<InstanceType<typeof MenuSelect>>()
const noteField = ref<InstanceType<typeof ReviewNote>>()
const suggestion = '该内容违反社区规范，已予以删除。'
const reasonError = ref('')
const noteError = ref('')
function checkReason() {
  reasonError.value = reason.value ? '' : '请选择删除原因。'
}
function checkNote() {
  noteError.value = !note.value.trim() ? '请填写删除说明。'
    : lengthOf(note.value) > 200 ? '说明最多 200 字。' : ''
}
const needsReason = computed(() => session.identity === 'admin' && (!props.mine || forceReason.value))
async function remove() {
  if (busy.value) return
  const text = note.value.trim()
  if (needsReason.value) {
    checkReason()
    checkNote()
    if (reasonError.value || noteError.value) {
      await nextTick()
      const field = reasonError.value ? reasonField : noteField
      field.value?.focus()
      return
    }
  }
  const params = needsReason.value ? { reason_code: reason.value, reason_detail: text || undefined } : undefined
  busy.value = true
  try {
    await props.submit(params)
    emit('close')
  } catch (err) {
    const failure = asFailure(err)
    if (failure.code === 40001 && session.identity === 'admin') forceReason.value = true
    error.value = failure.message
  } finally { busy.value = false }
}
</script>

<template>
  <BaseDialog ref="dialog" :title="title" persistent :busy="busy" @close="emit('close')">
    <form class="stack" novalidate @submit.prevent="remove">
      <slot />
      <template v-if="needsReason">
        <div class="reason-picker">
          <strong>删除原因（必填）</strong>
          <MenuSelect ref="reasonField" v-model="reason" label="删除原因" :options="{ '': '请选择', ...reasons }"
            :aria-invalid="!!reasonError" :aria-describedby="reasonError ? 'reason-error' : undefined" :disabled="busy"
            @update:model-value="reasonError = error = ''" />
          <small v-if="reasonError" id="reason-error" class="error" role="alert">{{ reasonError }}</small>
        </div>
        <ReviewNote ref="noteField" v-model="note" label="删除说明" :busy="busy" :error="noteError"
          :suggestion="suggestion" @update:model-value="noteError = error = ''" />
      </template>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button type="button" class="secondary" :disabled="busy" @click="dialog?.dismiss()">取消</button>
        <button class="primary danger" :disabled="busy">{{ busy ? '删除中…' : '确认删除' }}</button>
      </div>
    </form>
  </BaseDialog>
</template>
