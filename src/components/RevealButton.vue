<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Eye } from '@lucide/vue'
import { reveal, type Target } from '../api/admin'
import { dateLabel } from '../api/forum'
import { asFailure } from '../api/client'
import { useModeration, targetKey } from '../stores/moderation'
import { useSession } from '../stores/session'
import visitor from '../assets/tenzor.png'
import BaseDialog from './BaseDialog.vue'

const props = defineProps<{ target: Target; excerpt: string; unknown?: boolean }>()
const emit = defineEmits<{ gone: [] }>()
const session = useSession()
const mod = useModeration()
const route = useRoute()
const key = computed(() => targetKey(props.target))
const step = ref<'closed' | 'preview' | 'confirm' | 'waiting' | 'result' | 'error'>('closed')
const data = shallowRef<Awaited<ReturnType<typeof reveal>>>()
const error = ref('')
const failed = ref(false)
let request: AbortController | undefined
function clear() {
  request?.abort()
  request = undefined
  data.value = undefined
  failed.value = false
  error.value = ''
  step.value = 'closed'
}
window.addEventListener('pagehide', clear)
onScopeDispose(() => { clear(); window.removeEventListener('pagehide', clear) })
watch([key, () => session.version, () => mod.admin, () => route.fullPath], clear, { flush: 'sync' })
async function confirm() {
  if (step.value !== 'confirm' || !mod.admin || mod.hidden.has(key.value)) return
  step.value = 'waiting'
  request = new AbortController()
  const { signal } = request
  try {
    const result = await session.call(auth => reveal(props.target, auth), signal)
    if (signal.aborted || !mod.admin) return
    data.value = result
    step.value = 'result'
  } catch (err) {
    if (signal.aborted) return
    const f = asFailure(err)
    const denied = f.status === 403 || f.code === 40302
    const gone = f.status === 404 || f.code === 40401
    if (f.code === 40906 || denied || gone) mod.hidden.add(key.value)
    if (gone && props.unknown) {
      clear()
      session.message = '评论已删除或不存在。'
      emit('gone')
      return
    }
    error.value = f.code === 40906 ? '该' + (props.target.target_type === 'comment' ? '评论' : '帖子') + '非匿名发布。'
      : denied ? '没有查看权限。' : gone ? '内容已删除或不存在。' : '未能查看身份，请关闭后重新确认。'
    step.value = 'error'
  }
}
</script>

<template>
  <button v-if="mod.admin && !mod.hidden.has(key)" class="text-link reveal" @click="step = 'preview'">
    <Eye :size="17" />{{ unknown ? '核实评论作者（仅匿名可查）' : '查看匿名身份' }}
  </button>
  <BaseDialog v-if="step !== 'closed' && mod.admin" title="查看匿名身份" persistent @close="clear">
    <div class="stack">
      <template v-if="step === 'preview' || step === 'confirm'">
        <strong>{{ target.target_type === 'comment' ? '评论' : '帖子' }} #{{ target.target_id }}</strong>
        <p class="report-excerpt">{{ excerpt || '暂无摘要' }}</p>
        <p>{{ step === 'preview' ? '仅限审核需要，每次查看都会留下记录。' : '查看会留下审核记录，确定继续？' }}</p>
      </template>
      <p v-if="step === 'waiting'" role="status">正在查询…</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <template v-if="data">
        <div class="person-name">
          <img class="avatar" :src="!failed && data.user.avatar_url || visitor" alt="" @error="failed = true" />
          <strong>{{ data.user.nickname }}</strong>
        </div>
        <p>学号 {{ data.user.student_no }}</p>
        <small>查看时间 {{ dateLabel(data.revealed_at) }}</small>
      </template>
      <div class="actions">
        <button class="secondary" @click="clear">{{ data || error ? '关闭' : '取消' }}</button>
        <button v-if="step === 'preview'" class="primary" @click="step = 'confirm'">下一步</button>
        <button v-else-if="step === 'confirm'" class="primary" @click="confirm">确认查看</button>
      </div>
    </div>
  </BaseDialog>
</template>
