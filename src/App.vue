<script setup lang="ts">
import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from './stores/session'
import { allows } from './domain/forum'
import AuthDialog from './components/AuthDialog.vue'
import StatePanel from './components/StatePanel.vue'
import { useMotion } from './composables/useMotion'
const motion = useMotion()

const session = useSession()
const router = useRouter()
const route = useRoute()
watch(() => session.identity, identity => {
  if (identity === 'banned' && route.meta.access === 'active' && session.unsaved) return
  if (!allows(identity, route.meta.access ?? 'public')) {
    if (session.loginOpen) session.destination = route.fullPath
    void router.replace('/')
  } else if (session.guest && (route.query.keyword || route.query.inbox)) {
    if (session.loginOpen && !session.destination) session.destination = route.fullPath
    const query = { ...route.query }
    delete query.keyword
    delete query.inbox
    void router.replace({ path: route.path, query, hash: route.hash })
  }
})
function retry(asGuest: boolean) {
  if (asGuest) session.end(false)
  location.reload()
}
</script>

<template>
  <StatePanel v-if="session.restoring" kind="loading" title="正在恢复登录…" />
  <StatePanel v-else-if="session.restoreError" kind="error" :title="session.restoreError">
    <button class="primary" @click="retry(false)">重试</button>
    <button class="text-link" @click="retry(true)">以游客身份继续</button>
  </StatePanel>
  <RouterView v-else />
  <AuthDialog v-if="session.loginOpen && !session.restoreError" />
  <div role="status" aria-atomic="true">
    <Transition name="toast" :css="motion">
      <div v-if="session.message" class="toast">{{ session.message }}</div>
    </Transition>
  </div>
</template>
