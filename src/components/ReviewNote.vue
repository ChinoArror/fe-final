<script setup lang="ts">
import { nextTick, ref, useId } from 'vue'
import { ArrowRight } from '@lucide/vue'
import { lengthOf } from '../api/forum'

const props = defineProps<{ label: string; suggestion: string; busy: boolean; error: string }>()
const text = defineModel<string>({ required: true })
const id = useId()
const field = ref<HTMLTextAreaElement>()
const focus = () => field.value?.focus()
defineExpose({ focus })
function accept(event?: KeyboardEvent) {
  if (props.busy || text.value || event?.isComposing || event?.keyCode === 229 ||
      event?.altKey || event?.ctrlKey || event?.metaKey || event?.shiftKey) return
  event?.preventDefault()
  text.value = props.suggestion
  void nextTick(() => {
    focus()
    field.value?.setSelectionRange(text.value.length, text.value.length)
  })
}
</script>

<template>
  <div class="review-note">
    <label :for="id">{{ label }}（必填）</label>
    <textarea :id="id" ref="field" v-model="text" name="review-note" rows="3" required :readonly="busy"
      :placeholder="suggestion" :aria-invalid="!!error || lengthOf(text) > 200"
      :aria-describedby="id + '-help'" @keydown.right="accept" />
    <div :id="id + '-help'" class="note-help">
      <small v-if="error" role="alert" class="error">{{ error }}</small>
      <button v-if="!text" type="button" :disabled="busy" @click="accept()">
        按 <kbd aria-label="右方向键"><ArrowRight :size="15" /></kbd> 填入建议
      </button>
      <small :class="{ error: lengthOf(text) > 200 }">{{ lengthOf(text) }}/200</small>
    </div>
  </div>
</template>

<style scoped>
.review-note { min-width: 0; }
.review-note textarea { display: block; width: 100%; margin-top: 7px; font-weight: 400; }
.review-note textarea:placeholder-shown { background: #f5f6f8; }
.review-note textarea::placeholder { color: #697180; }
.note-help { display: flex; flex-wrap: wrap; align-items: center; gap: 0 6px; min-height: 44px; margin-bottom: -8px; }
.note-help button { font-size: .8125rem; color: var(--accent-text); gap: 5px; }
.note-help small:last-child { margin-left: auto; }
kbd { display: inline-grid; place-items: center; width: 25px; height: 20px; border: 1px solid var(--control); border-radius: 5px; }
</style>
