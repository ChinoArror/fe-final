<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { House, LogIn, LogOut, Menu, MessageSquareMore, Plus, Search, Send, ShieldCheck, UserRound } from '@lucide/vue'
import { preview } from '../app/catalog'
import { lengthOf } from '../api/forum'
import BaseDialog from '../components/BaseDialog.vue'
import StatePanel from '../components/StatePanel.vue'
import { identityLabels, useSession } from '../stores/session'
import visitor from '../assets/tenzor.png'

const route = useRoute()
const router = useRouter()
const session = useSession()
const panel = ref<'account' | 'messages' | null>(null)
const keyword = ref('')
const searchError = ref(false)
const avatarFailed = ref(false)
const title = computed(() => panel.value === 'messages' ? '消息' : '我的账户')
watch(() => route.query.keyword, value => {
  keyword.value = typeof value === 'string' ? value : ''
  searchError.value = false
}, { immediate: true })
watch([() => route.path, () => session.version], () => {
  panel.value = null
  if (session.guest) keyword.value = ''
  avatarFailed.value = false
})
function account() {
  if (session.guest) session.askLogin()
  else panel.value = 'account'
}
function navigate(path: string) {
  if (session.guest) return session.askLogin(path)
  void router.push(path)
}
function search() {
  if (session.guest) return session.askLogin()
  const term = keyword.value.trim()
  searchError.value = lengthOf(term) > 50
  if (searchError.value) return
  void router.push({ name: 'discover', query: { board_id: route.query.board_id, keyword: term || undefined } })
}
function closePanel() {
  panel.value = null
  if (route.query.inbox) {
    const query = { ...route.query }
    delete query.inbox
    void router.replace({ path: route.path, query })
  }
}
</script>

<template>
  <a class="skip" href="#content">跳到正文</a>
  <header class="topbar">
    <div class="frame">
      <RouterLink class="brand" to="/" aria-label="Tenzor Forum 首页">
        <Send :stroke-width="2.4" /><span>Tenzor Forum</span>
      </RouterLink>
      <form class="search" role="search" @submit.prevent="search">
        <button class="icon-button" aria-label="搜索"><Search /></button>
        <input v-model="keyword" type="search" aria-label="搜索帖子" :aria-invalid="searchError"
          :aria-describedby="searchError ? 'error-search' : undefined"
          :placeholder="session.guest ? '登录探索更多内容' : '搜索帖子或关键词…'"
          :readonly="session.guest" @input="searchError = false" @click="session.guest && session.askLogin()" />
        <span v-if="searchError" id="error-search" class="error search-error" role="alert">关键词最多 50 字。</span>
      </form>
      <div class="accounts">
        <button class="primary publish" :class="{ muted: session.guest }"
          @click="navigate(router.resolve({ name: 'new', query: { board_id: route.query.board_id } }).fullPath)">
          <Plus :size="19" />发帖
        </button>
        <button v-if="session.guest" class="primary login" @click="account">登录</button>
        <button class="account" :aria-label="session.guest ? '游客，登录' : '账户与身份'" @click="account">
          <strong v-if="!session.guest">{{ session.name }}</strong>
          <span>
            <img v-if="session.guest" :src="visitor" alt="" width="44" height="44" />
            <img v-else-if="session.user?.avatar_url && !avatarFailed" class="avatar" :src="session.user.avatar_url"
              alt="" @error="avatarFailed = true" />
            <img v-else class="avatar" :src="visitor" alt="" />
            <small>{{ identityLabels[session.identity] }}</small>
          </span>
        </button>
      </div>
    </div>
  </header>
  <div class="frame body-frame" :class="{
    reading: route.name === 'post', composing: route.name === 'new' || route.name === 'edit',
    browsing: route.name === 'discover',
  }">
    <nav class="rail" aria-label="主要导航">
      <button :class="{ chosen: route.meta.section === 'discover' }"
        :aria-current="route.name === 'discover' ? 'page' : undefined" @click="navigate('/')"><House />发现</button>
      <button @click="session.guest ? session.askLogin('/?inbox=like') : panel = 'messages'">
        <MessageSquareMore />消息
      </button>
      <button :class="{ chosen: route.meta.section === 'me' }" :aria-current="route.name === 'me' ? 'page' : undefined"
        @click="navigate('/me')"><UserRound />我的</button>
      <RouterLink v-if="session.identity === 'admin'" class="desktop" to="/admin/users"
        :class="{ chosen: route.meta.section === 'admin' }"><ShieldCheck />管理中心</RouterLink>
      <button v-if="session.guest" class="desktop primary" @click="account"><LogIn />登录</button>
      <button class="desktop more" @click="account"><Menu />更多</button>
    </nav>
    <main id="content" tabindex="-1">
      <RouterView v-slot="{ Component }">
        <component :is="Component" :key="route.path" />
      </RouterView>
    </main>
  </div>
  <BaseDialog v-if="panel || route.query.inbox && !session.guest"
    :title="route.query.inbox ? '消息' : title" @close="closePanel">
    <StatePanel v-if="panel === 'messages' || route.query.inbox" title="暂无消息" detail="点赞、回复和系统通知会显示在这里。" />
    <div v-else class="stack">
      <strong>{{ session.name }} · {{ identityLabels[session.identity] }}</strong>
      <p v-if="preview">本地预览 · 示例数据</p>
      <p v-if="session.identity === 'banned'">账号已封禁，仍可浏览和搜索帖子。</p>
      <RouterLink class="text-link" to="/me" @click="panel = null">个人中心</RouterLink>
      <button class="secondary" @click="session.signOut"><LogOut :size="18" />退出登录</button>
    </div>
  </BaseDialog>
</template>
