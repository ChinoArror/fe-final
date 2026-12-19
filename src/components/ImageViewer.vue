<script setup lang="ts">
import { nextTick, ref, watch, watchEffect } from 'vue'
import { ChevronLeft, ChevronRight, ImageOff, Maximize2 } from '@lucide/vue'
import type { Picture } from '../api/forum'
import BaseDialog from './BaseDialog.vue'
import { useMotion } from '../composables/useMotion'
const motion = useMotion()

const props = defineProps<{ images: Picture[]; initial: number }>()
const index = ref(0)
watch(() => props.initial, n => {
  index.value = Number.isInteger(n) && n > 0 && n <= props.images.length ? n - 1 : 0
}, { immediate: true })
watch(() => props.images.length, length => {
  index.value = Math.max(0, Math.min(index.value, length - 1))
})
const open = ref(false)
const expand = ref<HTMLButtonElement>()
async function close() {
  open.value = false
  await nextTick()
  expand.value?.focus({ preventScroll: true })
}
watchEffect(() => {
  for (const n of [index.value - 1, index.value + 1]) {
    const adjacent = props.images[n]
    if (adjacent) new Image().src = adjacent.url
  }
})
const failed = ref(false)
watch(() => props.images[index.value]?.url, () => { failed.value = false })
const direction = ref(1)
let start: Touch | undefined
function slide(step: number) {
  const next = index.value + step
  if (next < 0 || next >= props.images.length) return
  direction.value = step
  failed.value = false
  index.value = next
}
function swipe(event: TouchEvent) {
  const end = event.changedTouches[0]
  if (!start || !end) return
  const dx = end.clientX - start.clientX
  if (Math.abs(dx) > Math.max(45, Math.abs(end.clientY - start.clientY))) slide(dx > 0 ? -1 : 1)
  start = undefined
}
</script>

<template>
  <div class="viewer" @keydown.left.prevent="slide(-1)" @keydown.right.prevent="slide(1)">
    <component :is="open ? BaseDialog : 'div'" :title="open ? '查看图片' : undefined"
      :class="{ lightbox: open }" @close="close">
      <div class="slide" :style="{ '--direction': direction }" @touchend="swipe"
        @touchstart="start = $event.touches.length === 1 ? $event.touches[0] : undefined">
        <button v-if="failed" class="image-fallback" @click="failed = false"><ImageOff />加载失败，点击重试</button>
        <Transition v-else name="picture" :css="motion">
          <img v-if="images[index]" :key="index" :src="images[index]?.url" :alt="'帖子配图 ' + (index + 1)"
            @error="index === Number(($event.target as HTMLElement).dataset.index) && (failed = true)" :data-index="index" />
        </Transition>
        <button v-if="!open" ref="expand" class="expand" aria-label="放大图片" @click="open = true"><Maximize2 :size="18" /></button>
        <template v-if="images.length > 1">
          <button class="prev" aria-label="上一张" :disabled="!index" @click="slide(-1)"><ChevronLeft /></button>
          <button class="next" aria-label="下一张" :disabled="index + 1 === images.length" @click="slide(1)"><ChevronRight /></button>
          <span aria-live="polite">{{ index + 1 }} / {{ images.length }}</span>
        </template>
      </div>
    </component>
  </div>
</template>
