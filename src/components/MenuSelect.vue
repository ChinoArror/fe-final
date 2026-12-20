<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { Check, ChevronDown } from '@lucide/vue'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ label: string; modelValue: string; options: Record<string, string>; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const id = useId()
const trigger = ref<HTMLButtonElement>()
const menu = ref<HTMLElement>()
const keys = computed(() => Object.keys(props.options))
const open = ref(false)
const cursor = ref(0)
const focus = () => trigger.value?.focus({ preventScroll: true })
defineExpose({ focus })

function close() {
  open.value = false
  menu.value?.hidePopover?.()
}
function place() {
  if (!trigger.value || !menu.value) return
  const rect = trigger.value.getBoundingClientRect()
  const panel = menu.value
  const above = rect.top - 14
  const below = innerHeight - rect.bottom - 14
  const up = below < panel.scrollHeight && above > below
  Object.assign(panel.style, {
    minWidth: rect.width + 'px',
    maxHeight: Math.max(44, up ? above : below) + 'px',
    top: up ? 'auto' : rect.bottom + 6 + 'px',
    bottom: up ? innerHeight - rect.top + 6 + 'px' : 'auto',
  })
  panel.style.left = Math.max(8, Math.min(rect.left, document.documentElement.clientWidth - panel.offsetWidth - 8)) + 'px'
}
function highlight(index: number) {
  cursor.value = Math.min(keys.value.length - 1, Math.max(0, index))
  menu.value?.children[cursor.value]?.scrollIntoView({ block: 'nearest' })
}
async function show() {
  if (props.disabled || open.value) return
  focus()
  open.value = true
  await nextTick()
  if (!open.value || !menu.value) return
  menu.value.showPopover?.()
  place()
  highlight(keys.value.indexOf(props.modelValue))
}
function choose(key: string) {
  close()
  focus()
  if (key !== props.modelValue) emit('update:modelValue', key)
}
function keydown(event: KeyboardEvent) {
  if (event.isComposing || event.metaKey || event.ctrlKey) return
  const key = event.key
  if (key === 'Tab') return close()
  if (key === 'Escape' && open.value) close()
  else if (key === 'ArrowDown' || key === 'ArrowUp') {
    if (!open.value) void show()
    else highlight(cursor.value + (key === 'ArrowDown' ? 1 : -1))
  } else if (open.value && (key === 'Home' || key === 'End')) highlight(key === 'Home' ? 0 : keys.value.length - 1)
  else if (open.value && (key === 'Enter' || key === ' ')) choose(keys.value[cursor.value]!)
  else return
  event.preventDefault()
  event.stopPropagation()
}
watch(open, (shown, _, cleanup) => {
  if (!shown) return
  const controller = new AbortController()
  const opts = { capture: true, signal: controller.signal }
  document.addEventListener('pointerdown', e => {
    if (!e.composedPath().includes(trigger.value!) && !e.composedPath().includes(menu.value!)) close()
  }, opts)
  document.addEventListener('scroll', e => { if (e.target !== menu.value) place() }, opts)
  window.addEventListener('resize', place, opts)
  cleanup(() => controller.abort())
})
</script>

<template>
  <button ref="trigger" v-bind="$attrs" class="menu-select" type="button" role="combobox"
    :disabled="disabled" :aria-label="label" :aria-expanded="open" :aria-controls="id"
    :aria-activedescendant="open ? id + '-' + cursor : undefined"
    @keydown="keydown" @click="open ? close() : show()" @blur="close">
    {{ options[modelValue] }}<ChevronDown :size="17" />
  </button>
  <div v-show="open" :id="id" ref="menu" popover="manual" class="select-options" role="listbox"
    :aria-label="label" @mousedown.prevent>
    <div v-for="(key, index) in keys" :id="id + '-' + index" :key="key" role="option"
      :aria-selected="modelValue === key" :class="{ active: index === cursor }"
      @pointermove="cursor = index" @click="choose(key)">
      {{ options[key] }}<Check v-if="key === modelValue" :size="17" />
    </div>
  </div>
</template>

<style scoped>
.menu-select {
  justify-content: space-between;
  gap: 12px;
  border: 1px solid var(--control);
  border-radius: 12px;
  padding: 6px 12px;
  background: white;
  color: var(--ink);
  font-weight: 400;
}
.menu-select[aria-expanded=true] { border-color: var(--accent); color: var(--accent-text); }
.menu-select[aria-expanded=true] svg { transform: rotate(180deg); }
.menu-select[aria-invalid=true] { border-color: var(--danger); }
.select-options {
  position: fixed;
  inset: auto;
  z-index: 10;
  width: max-content;
  max-width: calc(100vw - 16px);
  overflow-y: auto;
  overscroll-behavior: contain;
  margin: 0;
  padding: 5px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: white;
  color: var(--text);
  font-size: 1rem;
  font-weight: 400;
  box-shadow: 0 8px 28px #1522361c, 0 2px 6px #1522360a;
}
[role=option] {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  cursor: pointer;
  min-height: 44px;
  padding: 6px 11px;
  border-radius: 9px;
}
[role=option]:not([aria-selected=true])::after { content: ""; width: 17px; }
[role=option][aria-selected=true] { color: var(--accent-text); font-weight: 600; background: var(--surface); }
[role=option].active { background: var(--selected); }
@media (prefers-reduced-motion: no-preference) {
  .menu-select svg { transition: transform 160ms var(--ease-out); }
  .select-options { animation: veil 140ms var(--ease-out); }
}
</style>
