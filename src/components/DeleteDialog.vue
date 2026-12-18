<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { lengthOf, type Reason } from '../api/forum'
import { asFailure } from '../api/client'
import { useSession } from '../stores/session'
import { reasons } from '../api/community'
import BaseDialog from './BaseDialog.vue'

const props = defineProps<{ title: string; mine: boolean; submit: (params?: Reason) => Promise<void> }>()
const emit = defineEmits<{ close: [] }>()
const session = useSession()
const reason = ref('')
const note = ref('')
const busy = ref(false)
const error = ref('')
const forceReason = ref(false)
const dialog = ref<InstanceType<typeof BaseDialog>>()
const reasonField = ref<HTMLSelectElement>()
const noteField = ref<HTMLTextAreaElement>()
const reasonError = ref('')
const noteError = ref('')
function checkReason() {
  reasonError.value = reason.value ? '' : '请选择删除原因。'
}
function checkNote() {
  noteError.value = reason.value === 'other' && !note.value.trim() ? '请填写具体原因。'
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
    <form class="stack" @submit.prevent="remove">
      <slot />
      <template v-if="needsReason">
        <label>删除原因
          <select ref="reasonField" v-model="reason" :aria-invalid="!!reasonError"
            :aria-describedby="reasonError ? 'reason-error' : undefined" :disabled="busy"
            @blur="checkReason" @change="reasonError = noteError = error = ''">
            <option value="">请选择</option>
            <option v-for="(label, code) in reasons" :key="code" :value="code">{{ label }}</option>
          </select>
          <small v-if="reasonError" id="reason-error" class="error">{{ reasonError }}</small>
        </label>
        <label>说明{{ reason === 'other' ? '（必填）' : '（选填）' }}
          <small>{{ lengthOf(note) }}/200</small>
          <textarea ref="noteField" v-model="note" rows="3" placeholder="最多 200 字" :readonly="busy"
            :aria-invalid="!!noteError" :aria-describedby="noteError ? 'note-error' : undefined"
            @blur="checkNote" @input="noteError = error = ''" />
          <small v-if="noteError" id="note-error" class="error">{{ noteError }}</small>
        </label>
      </template>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button type="button" class="secondary" :disabled="busy" @click="dialog?.dismiss()">取消</button>
        <button class="primary danger" :disabled="busy">{{ busy ? '删除中…' : '确认删除' }}</button>
      </div>
    </form>
  </BaseDialog>
</template>
