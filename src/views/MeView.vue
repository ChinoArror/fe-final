<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { personalPosts, type Page } from '../api/forum'
import { useSession, identityLabels } from '../stores/session'
import { useLatestRequest } from '../composables/useLatestRequest'
import PostCard from '../components/PostCard.vue'
import Pager from '../components/Pager.vue'
import StatePanel from '../components/StatePanel.vue'

const session = useSession()
const route = useRoute()
const router = useRouter()
const tab = computed(() => route.query.tab === 'favorites' ? 'favorites' : 'posts')
const page = computed(() => {
  const value = Number(route.query.page)
  return Number.isSafeInteger(value) && value > 0 ? value : 1
})
const records = ref<Page>()
const { result, run } = useLatestRequest(signal => session.call(auth =>
  personalPosts(tab.value, page.value, auth), signal), () => session.version)
function change(n: number) {
  return { name: 'me', query: { tab: tab.value, page: n } }
}
watch([page, tab, () => session.version], () => {
  records.value = undefined
  if (!session.guest && route.name === 'me') void run()
}, { immediate: true })
watch(result, state => {
  if (state.status !== 'success') return
  if (page.value > 1 && !state.data.list.length) {
    void router.replace(change(Math.max(1, Math.min(page.value - 1, Math.ceil(state.data.total / state.data.page_size)))))
  } else records.value = state.data
})
</script>

<template>
  <div v-if="!session.guest" class="stream">
    <section class="notice surface">
      <div class="profile">
        <h1>{{ session.name }}</h1><small>{{ identityLabels[session.identity] }}</small>
        <RouterLink v-if="session.identity === 'admin'" class="text-link" to="/admin">管理中心</RouterLink>
        <button class="text-link" @click="session.signOut">退出登录</button>
      </div>
      <p v-if="session.user?.bio">{{ session.user.bio }}</p>
      <nav class="tabs">
        <RouterLink to="/me" :aria-current-value="tab === 'posts' ? 'page' : 'false'" :class="{ chosen: tab === 'posts' }">我的帖子</RouterLink>
        <RouterLink to="/me?tab=favorites" :aria-current-value="tab === 'favorites' ? 'page' : 'false'" :class="{ chosen: tab === 'favorites' }">我的收藏</RouterLink>
      </nav>
    </section>
    <StatePanel v-if="result.status === 'error'" kind="error" :title="result.error.message">
      <button class="primary" @click="run()">重试</button>
    </StatePanel>
    <StatePanel v-else-if="result.status !== 'success' || !records" kind="loading" title="正在加载…" />
    <StatePanel v-else-if="!records.list.length" :title="tab === 'posts' ? '还没有发过帖子' : '还没有收藏帖子'" />
    <template v-else>
      <template v-for="post in records.list" :key="post.id">
        <div v-if="post.status === 'deleted'" class="row"><strong>{{ post.title }}</strong><span>已删除</span></div>
        <PostCard v-else :post="post" @unsaved="tab === 'favorites' && run()" />
      </template>
      <Pager :page="page" :more="records.has_more" @change="router.push(change($event))" />
    </template>
  </div>
</template>
