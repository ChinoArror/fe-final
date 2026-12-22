<script setup lang="ts">
import TickBox from '../components/TickBox.vue'
import { moveTab } from '../composables/useMotion'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Search, ShieldBan, ShieldCheck } from '@lucide/vue'
import { listUsers, listReview, setUserStatus, type AdminUser } from '../api/admin'
import { dateLabel, lengthOf } from '../api/forum'
import { useModeration } from '../stores/moderation'
import { useLatestRequest } from '../composables/useLatestRequest'
import { useSession } from '../stores/session'
import visitor from '../assets/tenzor.png'
import StatePanel from '../components/StatePanel.vue'
import Pager from '../components/Pager.vue'
import ReportQueue from '../components/ReportQueue.vue'
import ReviewPosts from '../components/ReviewPosts.vue'
import DecisionDialog from '../components/DecisionDialog.vue'
import MenuSelect from '../components/MenuSelect.vue'

const route = useRoute()
const router = useRouter()
const session = useSession()
const mod = useModeration()
const usersTab = computed(() => route.name === 'users')
const reports = computed(() => route.name === 'review' && route.query.panel === 'reports')
const input = ref('')
const keyword = ref('')
const status = ref<AdminUser['status'] | ''>('')
const account = ref<AdminUser>()
const broken = ref(new Set<number>())
const userPage = ref(1)
const deleted = computed(() => route.query.include_deleted === 'true')
const anonymous = computed(() => route.query.anonymous_only === 'true')
const postPage = computed(() => {
  const n = Number(route.query.post_page)
  return Number.isSafeInteger(n) && n > 0 ? n : 1
})
const size = computed(() => route.query.size === '100' ? 100 : route.query.size === '50' ? 50 : 20)
const scope = computed(() => [deleted.value, anonymous.value, postPage.value, size.value].join('-'))
const { result: users, run: loadUsers } = useLatestRequest(signal => session.call(auth =>
  listUsers({ page: userPage.value, keyword: keyword.value || undefined, status: status.value || undefined }, auth), signal),
  () => session.version)
const { result: posts, run: loadPosts } = useLatestRequest(signal => session.call(auth =>
  listReview({ page: postPage.value, page_size: size.value, include_deleted: deleted.value, anonymous_only: anonymous.value }, auth), signal),
  () => session.version)
const userTotal = ref<number>()
const postTotal = ref<number>()
const current = computed(() => usersTab.value ? users.value : posts.value)
const page = computed(() => usersTab.value ? userPage.value : postPage.value)
function filter(n = 1, include = deleted.value, anon = anonymous.value, replace = false, limit: number = size.value) {
  const location = { name: 'review', query: { include_deleted: include ? 'true' : undefined,
    anonymous_only: anon ? 'true' : undefined, post_page: n > 1 ? n : undefined, size: limit === 20 ? undefined : limit } }
  void (replace ? router.replace(location) : router.push(location))
}
let typing: ReturnType<typeof setTimeout>
watch([input, usersTab], ([value, active], _, cleanup) => {
  if (!active || lengthOf(value.trim()) > 50 || value.trim() === keyword.value) return
  typing = setTimeout(search, value.trim() ? 250 : 0)
  cleanup(() => clearTimeout(typing))
})
function search() {
  clearTimeout(typing)
  if (lengthOf(input.value.trim()) > 50) return
  if (keyword.value === input.value.trim() && userPage.value === 1) void loadUsers()
  keyword.value = input.value.trim()
  userPage.value = 1
}
watch([keyword, status, userPage, usersTab], () => {
  account.value = undefined
  if (!mod.admin || !usersTab.value && userTotal.value != null) return
  userTotal.value = undefined
  void loadUsers()
}, { immediate: true })
watch([scope, () => mod.revision, usersTab, reports], () => {
  if (!mod.admin) return
  postTotal.value = undefined
  void loadPosts()
}, { immediate: true })
watch(users, result => {
  if (result.status !== 'success') return
  userTotal.value = result.data.total
  if (userPage.value > 1 && !result.data.list.length) userPage.value = Math.max(1, Math.ceil(result.data.total / result.data.page_size))
})
watch(posts, result => {
  if (result.status !== 'success') return
  postTotal.value = result.data.total
  if (!usersTab.value && !reports.value && postPage.value > 1 && !result.data.list.length)
    filter(Math.max(1, Math.ceil(result.data.total / result.data.page_size)), deleted.value, anonymous.value, true)
})
async function changeStatus(note?: string) {
  const user = account.value
  if (!mod.admin || !user || user.role === 'admin' || user.id === session.user?.id) return
  const next = user.status === 'normal' ? 'banned' : 'normal'
  await session.call(auth => setUserStatus(user.id, next, note, auth))
  session.message = next === 'banned' ? '已封禁该用户。' : '已解除封禁。'
  void loadUsers()
}
function go(n: number) {
  if (usersTab.value) userPage.value = n
  else filter(n)
  document.getElementById('admin-tabs')?.scrollIntoView()
}
</script>

<template>
  <section v-if="mod.admin" class="moderation">
    <h1>管理中心</h1>
    <nav id="admin-tabs" class="tabs" aria-label="管理功能" @keydown="moveTab">
      <RouterLink to="/admin/users">用户管理 <span v-if="userTotal != null">{{ userTotal }}</span></RouterLink>
      <RouterLink to="/admin/posts">帖子审查 <span v-if="postTotal != null">{{ postTotal }}</span></RouterLink>
    </nav>
    <ReportQueue v-if="reports" />
    <template v-else>
      <template v-if="usersTab">
        <form class="mod-tools" role="search" aria-label="查找用户" @submit.prevent="search">
          <div class="user-search">
            <input v-model="input" type="search" aria-label="学号或昵称" placeholder="搜索学号或昵称"
              :aria-invalid="lengthOf(input.trim()) > 50" />
            <button class="icon-button" aria-label="搜索用户"><Search /></button>
          </div>
          <MenuSelect label="用户状态" :model-value="status" :options="{ '': '全部状态', normal: '正常', banned: '已封禁' }"
            @update:model-value="status = $event as AdminUser['status'] | ''; userPage = 1" />
        </form>
        <p v-if="lengthOf(input.trim()) > 50" class="error" role="alert">关键词最多 50 字。</p>
        <ul v-if="users.status === 'success'" class="user-list">
          <li v-for="user in users.data.list" :key="user.id">
            <img class="avatar" :src="!broken.has(user.id) && user.avatar_url || visitor" alt="" @error="broken.add(user.id)" />
            <div>
              <strong>{{ user.nickname }}</strong>
              <small>{{ user.student_no }}</small>
              <small :class="{ error: user.status === 'banned' }">
                {{ user.role === 'admin' ? '管理员' : '注册用户' }} · {{ user.status === 'normal' ? '正常' : '已封禁' }}
              </small>
              <small v-if="user.created_at">{{ dateLabel(user.created_at) }} 注册</small>
            </div>
            <strong v-if="user.id === session.user?.id">我</strong>
            <button v-else-if="user.role !== 'admin'" :class="user.status === 'normal' ? 'error' : 'text-link'"
              @click="account = user">
              <component :is="user.status === 'normal' ? ShieldBan : ShieldCheck" :size="16" />
              {{ user.status === 'normal' ? '封禁' : '解封' }}
            </button>
          </li>
        </ul>
        <DecisionDialog v-if="account" :title="account.status === 'normal' ? '封禁用户' : '解除封禁'"
          :confirm="account.status === 'normal' ? '确认封禁' : '确认解封'"
          :suggestion="account.status === 'normal' ? '该账号违反社区规范，暂停发布和互动权限。' : '经复核，已解除限制，恢复发布和互动权限。'"
          :note="account.status === 'normal' ? '封禁原因' : '解封说明'" :danger="account.status === 'normal'"
          :submit="changeStatus" @close="account = undefined">
          <strong>{{ account.nickname }} · {{ account.student_no }}</strong>
          <p>{{ account.status === 'normal' ? '封禁后该用户仍可浏览、举报和修改资料，无法发布或互动。' : '解封后该用户可以重新发布和互动。' }}</p>
        </DecisionDialog>
      </template>
      <template v-else>
        <div class="mod-tools">
          <label><TickBox><input type="checkbox" :checked="deleted" @change="filter(1, !deleted)" /></TickBox>包含已删除</label>
          <label><TickBox><input type="checkbox" :checked="anonymous" @change="filter(1, deleted, !anonymous)" /></TickBox>仅匿名</label>
          <MenuSelect label="每页帖子数" :model-value="String(size)" :options="{ 20: '每页 20 篇', 50: '每页 50 篇', 100: '每页 100 篇' }"
            @update:model-value="filter(1, deleted, anonymous, false, Number($event))" />
        </div>
        <ReviewPosts :scope-key="scope" :loaded="posts.status === 'success'" :rows="posts.status === 'success' ? posts.data.list : []" />
      </template>
      <StatePanel v-if="current.status === 'error'" kind="error" :title="current.error.message">
        <button class="primary" @click="usersTab ? loadUsers() : loadPosts()">重试</button>
      </StatePanel>
      <StatePanel v-else-if="current.status !== 'success'" kind="loading" title="正在加载…" />
      <StatePanel v-else-if="!current.data.list.length" :title="usersTab ? '没有符合条件的用户' : '没有符合条件的帖子'" />
      <Pager v-else-if="current.data.has_more || page > 1" :page="page" :more="current.data.has_more" @change="go" />
    </template>
  </section>
</template>
