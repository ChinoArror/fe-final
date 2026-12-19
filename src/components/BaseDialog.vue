<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, useId } from 'vue'
import { X } from '@lucide/vue'

const props = defineProps<{ title: string; busy?: boolean; drawer?: boolean; persistent?: boolean; canClose?: () => boolean }>()
defineEmits<{ close: [] }>()
const heading = useId()
const element = ref<HTMLDialogElement>()
let timer: ReturnType<typeof setTimeout> | undefined
let reduced: MediaQueryList | undefined

function finishClose() {
  clearTimeout(timer)
  timer = undefined
  element.value?.close()
}

function dismiss() {
  if (props.busy || !element.value?.open || timer !== undefined) return
  if (props.canClose && !props.canClose()) return
  if (!reduced || reduced.matches) return finishClose()
  element.value.classList.add('leaving')
  // The native dialog owns focus and scroll locking until the exit has finished.
  timer = setTimeout(finishClose, props.drawer ? 180 : 150)
}

function motionChanged() {
  if (reduced?.matches && timer !== undefined) finishClose()
}
defineExpose({ dismiss })

function outside(event: PointerEvent | MouseEvent) {
  const dialog = element.value
  if (!dialog || event.target !== dialog) return false
  const box = dialog.getBoundingClientRect()
  return event.clientX < box.left || event.clientX > box.right
    || event.clientY < box.top || event.clientY > box.bottom
}

let startedOutside = false
function backdropClick(event: MouseEvent) {
  if (!props.persistent && startedOutside && outside(event)) dismiss()
  startedOutside = false
}

onMounted(() => {
  reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  reduced?.addEventListener('change', motionChanged)
  element.value?.showModal()
})
onBeforeUnmount(() => {
  reduced?.removeEventListener('change', motionChanged)
  finishClose()
})
</script>

<template>
  <dialog ref="element" :class="{ drawer }" :aria-labelledby="heading" @close="$emit('close')"
    @cancel.prevent="dismiss" @pointerdown="startedOutside = outside($event)" @click="backdropClick">
    <header class="dialog-head">
      <h2 :id="heading">{{ title }}</h2>
      <button type="button" class="icon-button" aria-label="关闭" :disabled="busy" autofocus @click="dismiss"><X /></button>
    </header>
    <slot />
  </dialog>
</template>
