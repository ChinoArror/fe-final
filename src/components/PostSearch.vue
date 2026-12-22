<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowUpRight, Search } from '@lucide/vue'
import { lengthOf, listPosts, type Post } from '../api/forum'
import { useSession } from '../stores/session'
import { useLatestRequest } from '../composables/useLatestRequest'

const route = useRoute()
const router = useRouter()
const session = useSession()
const field = ref<HTMLInputElement>()
const panel = ref<HTMLElement>()
const input = ref('')
const term = computed(() => input.value.trim())
const invalid = computed(() => lengthOf(term.value) > 50)
const open = ref(false)
const active = ref(-1)
const show = computed(() => open.value && !!term.value && !session.guest)
const { result, run, cancel } = useLatestRequest(signal => {
  const params: Record<string, string | number> = { keyword: term.value, page: 1, page_size: 5 }
  if (Number(route.query.board_id)) params.board_id = Number(route.query.board_id)
  return session.call(auth => listPosts(params, auth), signal)
}, () => session.version)
const rows = computed(() => result.value.status === 'success' ? result.value.data.list.slice(0, 5) : [])

function close() {
  open.value = false
  active.value = -1
}
watch([() => route.fullPath, () => session.version], () => {
  close()
  input.value = !session.guest && typeof route.query.keyword === 'string' ? route.query.keyword : ''
}, { immediate: true })
watch([term, show], (_, __, cleanup) => {
  active.value = -1
  cancel()
  if (!show.value || invalid.value) return
  const timer = setTimeout(run, 250)
  cleanup(() => clearTimeout(timer))
}, { flush: 'sync' })
function summary(post: Post) {
  const line = (post.summary || post.content || '').trim().split(/\r?\n/)[0]
  return line ? line.replace(/[.。…]+$/, '') + '…' : ''
}
function select(id: number) {
  close()
  field.value?.blur()
  void router.push({ name: 'post', params: { id } })
}
function search() {
  if (session.guest) return session.askLogin()
  if (invalid.value) { open.value = true; return }
  const post = rows.value[active.value]
  if (post) return select(post.id)
  close()
  field.value?.blur()
  void router.push({ name: 'discover', query: { board_id: route.query.board_id, keyword: term.value || undefined } })
}
function keys(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape' && show.value) {
    event.preventDefault()
    close()
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  open.value = true
  const count = rows.value.length
  if (!count) return
  active.value = event.key === 'ArrowDown' ? (active.value + 1) % count : active.value <= 0 ? count - 1 : active.value - 1
  panel.value?.children[active.value]?.scrollIntoView({ block: 'nearest' })
}
function blur(event: FocusEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) close()
}
</script>

<template>
  <form class="search" role="search" @submit.prevent="search" @focusout="blur">
    <button class="icon-button" aria-label="搜索" @click="active = -1"><Search /></button>
    <input ref="field" v-model="input" type="search" autocomplete="off" role="combobox"
      aria-label="搜索帖子" :aria-invalid="invalid" aria-autocomplete="list" :aria-expanded="show"
      :aria-controls="show ? 'search-options' : undefined" :aria-activedescendant="active >= 0 ? 'option-' + active : undefined"
      :placeholder="session.guest ? '登录探索更多内容' : '搜索帖子或关键词…'"
      :readonly="session.guest" @focus="open = true" @input="open = true" @keydown="keys"
      @click="session.guest ? session.askLogin() : open = true" />
    <Transition name="suggest">
      <div v-if="show" class="suggestions" @mousedown.prevent>
        <p v-if="invalid" role="alert" class="error">关键词最多 50 字。</p>
        <p v-else-if="result.status === 'error'" role="status">预览加载失败，按回车重新搜索</p>
        <p v-else-if="result.status !== 'success'" role="status">正在搜索…</p>
        <p v-else-if="!rows.length" role="status">没有匹配的帖子</p>
        <div id="search-options" ref="panel" role="listbox" aria-label="帖子预览">
          <div v-for="(post, i) in rows" :id="'option-' + i" :key="post.id" role="option"
            :aria-selected="active === i" @click="select(post.id)">
            <div><strong>{{ post.title }}</strong><small v-if="summary(post)">{{ summary(post) }}</small></div>
            <ArrowUpRight :size="17" />
          </div>
        </div>
      </div>
    </Transition>
  </form>
</template>

<style scoped>
.suggestions {
  position: absolute; inset: calc(100% + 10px) 0 auto; padding: 6px; z-index: 2;
  border-radius: 16px; background: white; border: 1px solid var(--line);
  box-shadow: 0 12px 32px #162d5424, 0 2px 6px #162d540a;
  overflow: auto; overscroll-behavior: contain; max-height: min(420px, 52dvh);
}
.suggestions p { padding: 14px; font-size: .875rem; }
[role=option] {
  display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 12px; align-items: center;
  border-radius: 10px; padding: 10px 12px; min-height: 48px; cursor: pointer;
}
[role=option]:hover, [aria-selected=true] { background: var(--surface); color: var(--accent-text); }
strong, small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
strong { font-size: .9375rem; }
small { margin-top: 2px; }
@media (max-width: 699px) {
  .suggestions { inset-block-start: calc(100% + 6px); max-height: min(42dvh, 300px); }
}
@media (prefers-reduced-motion: no-preference) {
  .suggest-enter-active { transition: transform 160ms var(--ease-out), opacity 140ms; }
  .suggest-enter-from { opacity: 0; transform: translateY(-6px); }
}
</style>
