<script setup lang="ts">
import { onScopeDispose, ref, watch } from 'vue'
import { useSession } from '../stores/session'
import { useModeration } from '../stores/moderation'
import { asFailure } from '../api/client'
import { createReport, reasons, type Report } from '../api/community'
import { lengthOf } from '../api/forum'
import BaseDialog from './BaseDialog.vue'

const props = defineProps<{ type: Report['target_type']; id: number; excerpt: string }>()
const emit = defineEmits<{ close: [] }>()
const session = useSession()
const mod = useModeration()
const dialog = ref<InstanceType<typeof BaseDialog>>()
const reason = ref<Report['reason_code']>()
const note = ref('')
const busy = ref(false)
const error = ref('')
const blocked = ref(false)
const controller = new AbortController()
onScopeDispose(() => controller.abort())
watch(() => session.version, () => emit('close'))

async function submit() {
  if (!reason.value || busy.value || blocked.value || lengthOf(note.value) > 200 || session.guest) return
  busy.value = true
  error.value = ''
  const data: Report = { target_type: props.type, target_id: props.id, reason_code: reason.value }
  if (note.value.trim()) data.reason_detail = note.value.trim()
  try {
    await session.call(auth => createReport(data, auth), controller.signal)
    mod.refresh(true)
    session.message = '举报已提交，等待管理员处理。'
    emit('close')
  } catch (err) {
    const failure = asFailure(err)
    blocked.value = [40302, 40401, 40905].includes(failure.code ?? 0)
    error.value = failure.code === 40905 ? '这条举报正在处理中。'
      : failure.fields.get('reason_detail') ?? failure.message
  } finally { busy.value = false }
}
</script>

<template>
  <BaseDialog ref="dialog" :title="type === 'post' ? '举报帖子' : '举报评论'" persistent :busy="busy" @close="emit('close')">
    <form class="stack" @submit.prevent="submit">
      <p class="report-excerpt">{{ excerpt }}</p>
      <fieldset class="report-options" :disabled="busy || blocked">
        <legend>选择举报原因</legend>
        <label v-for="(label, code) in reasons" :key="code">
          <input v-model="reason" type="radio" name="reason" :value="code" />{{ label }}
        </label>
      </fieldset>
      <details class="report-note">
        <summary>补充说明（选填）</summary>
        <label><textarea v-model="note" rows="3" aria-label="举报说明" :readonly="busy || blocked"
          :aria-invalid="lengthOf(note) > 200" aria-describedby="report-count" placeholder="请描述具体情况" /></label>
        <small id="report-count" :class="{ error: lengthOf(note) > 200 }">{{ lengthOf(note) }}/200</small>
      </details>
      <p v-if="error" role="alert" class="error">{{ error }}</p>
      <div class="actions">
        <button type="button" class="secondary" :disabled="busy" @click="dialog?.dismiss()">{{ blocked ? '关闭' : '取消' }}</button>
        <button v-if="!blocked" class="primary" :disabled="busy || !reason || lengthOf(note) > 200">
          {{ busy ? '提交中…' : '提交举报' }}
        </button>
      </div>
    </form>
  </BaseDialog>
</template>
