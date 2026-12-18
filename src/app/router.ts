import { createRouter, createWebHistory, type LocationQueryRaw } from 'vue-router'
import { allows, type Access } from '../domain/forum'
import { useSession } from '../stores/session'
import ForumShell from '../layouts/ForumShell.vue'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    access?: Access
    section?: 'discover' | 'me' | 'admin'
  }
}

const compose = () => import('../views/ComposeView.vue')
const admin = () => import('../views/AdminView.vue')

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      component: ForumShell,
      children: [
        { path: '', name: 'discover', component: () => import('../views/DiscoverView.vue'),
          meta: { title: '发现', section: 'discover' } },
        { path: 'posts/new', name: 'new', component: compose,
          meta: { title: '发帖', access: 'active' } },
        { path: 'posts/:id([1-9][0-9]*)', name: 'post', component: () => import('../views/PostView.vue'),
          meta: { title: '帖子详情' } },
        { path: 'posts/:id([1-9][0-9]*)/edit', name: 'edit', component: compose,
          meta: { title: '编辑帖子', access: 'active' } },
        { path: 'me', name: 'me', component: () => import('../views/MeView.vue'),
          meta: { title: '个人中心', access: 'auth', section: 'me' } },
        { path: 'admin', redirect: { name: 'users' } },
        { path: 'admin/users', name: 'users', component: admin,
          meta: { title: '用户管理', access: 'admin', section: 'admin' } },
        { path: 'admin/posts', name: 'review', component: admin,
          meta: { title: '帖子审查', access: 'admin', section: 'admin' } },
      ],
    },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('../views/NotFoundView.vue'),
      meta: { title: '页面未找到' } },
  ],
  scrollBehavior(to, from, saved) {
    if (saved) return saved
    if (to.path !== from.path || to.query.board_id !== from.query.board_id
      || to.query.page !== from.query.page || to.query.tab !== from.query.tab
      || to.query.keyword !== from.query.keyword) return { top: 0 }
    return false
  },
})

router.beforeEach(async (to, from) => {
  const session = useSession()
  await session.restore()
  if (session.restoreError) return
  if (to.name === 'not-found') return
  if (to.query.inbox !== undefined && !['like', 'reply', 'system'].includes(String(to.query.inbox))) {
    return { path: to.path, query: { ...to.query, inbox: undefined }, hash: to.hash, replace: true }
  }
  if (to.params.id && !Number.isSafeInteger(Number(to.params.id))) {
    return { name: 'not-found', params: { pathMatch: to.path.slice(1).split('/') } }
  }
  const { identity } = session
  if (!allows(identity, to.meta.access ?? 'public')) {
    if (identity === 'guest') session.askLogin(to.fullPath)
    else session.message = identity === 'banned' ? '账号已封禁，仍可浏览和搜索。' : '此页面仅管理员可用。'
    return from.name && allows(identity, from.meta.access ?? 'public') ? false : { name: 'discover', replace: true }
  }
  if (to.name === 'discover' && typeof to.query.keyword === 'string' && Array.from(to.query.keyword).length > 50) {
    session.message = '关键词最多 50 字。'
    return { path: '/', query: { ...to.query, keyword: undefined }, replace: true }
  }
  if (identity === 'guest' && ((to.name === 'discover' && to.query.keyword) || to.query.inbox)) {
    session.askLogin(to.fullPath)
    const query: LocationQueryRaw = { ...to.query }
    if (to.name === 'discover') delete query.keyword
    delete query.inbox
    return { path: to.path, query, hash: to.hash, replace: true }
  }
})

router.afterEach((to, _from, failure) => {
  if (!failure) document.title = to.meta.title ? `${to.meta.title} · Tenzor Forum` : 'Tenzor Forum'
})
