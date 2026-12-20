<script setup lang="ts">
import { onMounted, onScopeDispose, ref } from 'vue'
import { Minus, Plus, RotateCcw } from '@lucide/vue'
import BaseDialog from './BaseDialog.vue'

const props = defineProps<{ file: File }>()
const emit = defineEmits<{ close: []; apply: [file: File] }>()
const canvas = ref<HTMLCanvasElement>()
const ready = ref(false)
const busy = ref(false)
const error = ref('')
const zoom = ref(1)
const position = ref('')
let source: ImageBitmap | undefined
let disposed = false
let centerX = 0
let centerY = 0
let side = 0
let drag: { id: number; x: number; y: number; moved: boolean } | undefined

onScopeDispose(() => {
  disposed = true
  source?.close()
})
onMounted(async () => {
  try {
    const bitmap = await createImageBitmap(props.file)
    if (disposed) return bitmap.close()
    source = bitmap
    reset()
    ready.value = true
  } catch {
    error.value = '无法读取这张图片，请换一张试试。'
  }
})

// The crop is a square in original image pixels. The circular mask is preview-only.
function draw() {
  if (!source || !canvas.value) return
  const ctx = canvas.value.getContext('2d')
  if (!ctx) throw Error('Canvas unavailable')
  side = Math.min(source.width, source.height) / zoom.value
  centerX = Math.max(side / 2, Math.min(source.width - side / 2, centerX))
  centerY = Math.max(side / 2, Math.min(source.height - side / 2, centerY))
  const size = canvas.value.width
  ctx.clearRect(0, 0, size, size)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, centerX - side / 2, centerY - side / 2, side, side, 0, 0, size, size)
  const x = Math.round(centerX / source.width * 100)
  const y = Math.round(centerY / source.height * 100)
  position.value = '裁剪中心位于原图宽度的 ' + x + '%，高度的 ' + y + '%'
}
function reset() {
  if (!source) return
  zoom.value = 1
  centerX = source.width / 2
  centerY = source.height / 2
  draw()
}
function scale(value: number) {
  if (busy.value) return
  zoom.value = Math.max(1, Math.min(4, value))
  draw()
}
function move(dx: number, dy: number) {
  if (busy.value) return
  centerX -= dx * side
  centerY -= dy * side
  draw()
}
function start(e: PointerEvent) {
  if (!e.isPrimary || e.button !== 0 || !ready.value || busy.value) return
  const frame = e.currentTarget as HTMLElement
  frame.setPointerCapture(e.pointerId)
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
}
function pan(e: PointerEvent) {
  if (drag?.id !== e.pointerId) return
  const dx = e.clientX - drag.x
  const dy = e.clientY - drag.y
  if (!drag.moved && Math.hypot(dx, dy) < 3) return
  const width = (e.currentTarget as HTMLElement).getBoundingClientRect().width
  move(dx / width, dy / width)
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: true }
}
function end(e: PointerEvent) {
  if (drag?.id !== e.pointerId) return
  if (!drag.moved) {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    move(.5 - (e.clientX - box.left) / box.width, .5 - (e.clientY - box.top) / box.height)
  }
  drag = undefined
}
function apply() {
  if (!ready.value || busy.value || !canvas.value) return
  busy.value = true
  canvas.value.toBlob(blob => {
    if (disposed) return
    busy.value = false
    if (!blob) { error.value = '头像处理失败，请重试。'; return }
    emit('apply', new File([blob], 'avatar.png', { type: 'image/png' }))
  }, 'image/png')
}
</script>

<template>
  <BaseDialog title="裁剪头像" :busy="busy" persistent @close="emit('close')">
    <button v-show="ready" type="button" class="crop-frame" :disabled="busy"
      aria-label="移动图片，可使用方向键" aria-describedby="crop-help"
      @pointerdown="start" @pointermove="pan" @pointerup="end"
      @pointercancel="drag = undefined" @lostpointercapture="drag = undefined"
      @keydown.left.prevent="move(-.025, 0)" @keydown.right.prevent="move(.025, 0)"
      @keydown.up.prevent="move(0, -.025)" @keydown.down.prevent="move(0, .025)">
      <canvas ref="canvas" width="512" height="512" />
    </button>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-else-if="!ready" role="status">正在读取图片…</p>
    <template v-if="ready">
      <p id="crop-help">拖动图片或点击要居中的位置，圆框内为头像预览。</p>
      <span class="sr-only" aria-live="polite">{{ position }}</span>
      <div class="crop-zoom">
        <button type="button" class="icon-button" :disabled="busy || zoom <= 1" aria-label="缩小" @click="scale(zoom - .1)"><Minus /></button>
        <input type="range" min="1" max="4" step=".01" :value="zoom" :disabled="busy" aria-label="头像缩放"
          :aria-valuetext="Math.round(zoom * 100) + '%'" @input="scale(($event.target as HTMLInputElement).valueAsNumber)" />
        <button type="button" class="icon-button" :disabled="busy || zoom >= 4" aria-label="放大" @click="scale(zoom + .1)"><Plus /></button>
        <button type="button" class="icon-button" :disabled="busy" aria-label="重置裁剪" @click="reset"><RotateCcw /></button>
      </div>
    </template>
    <div class="actions">
      <button class="secondary" :disabled="busy" @click="emit('close')">取消</button>
      <button class="primary" :disabled="busy || !ready" @click="apply">使用头像</button>
    </div>
  </BaseDialog>
</template>

<style scoped>
.crop-frame {
  display: block; position: relative; overflow: hidden; width: min(100%, 45dvh);
  margin: auto; padding: 0; border-radius: var(--radius); background: var(--surface);
  cursor: grab; touch-action: none; -webkit-user-select: none; user-select: none;
}
.crop-frame:active { cursor: grabbing; }
.crop-frame canvas { display: block; width: 100%; height: auto; }
.crop-frame::after {
  content: ""; position: absolute; inset: 0; border-radius: 50%;
  border: 2px solid white; box-shadow: 0 0 0 200vmax #111e35a6, inset 0 0 5px #14284940;
}
#crop-help { font-size: .875rem; margin-top: 12px; }
.crop-zoom { display: flex; align-items: center; margin: 8px 0 16px; gap: 4px; }
.crop-zoom input { min-width: 0; flex: 1; height: 44px; accent-color: var(--accent); }
.crop-zoom button:disabled { background: none; opacity: .55; }
</style>
