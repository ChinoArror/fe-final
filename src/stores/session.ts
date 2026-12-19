import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import { authenticate, currentUser, logout, type Credentials, type Auth, type User } from '../api/forum'
import { asFailure, RequestFailure } from '../api/client'
import type { Identity } from '../domain/forum'
import { preview } from '../app/catalog'

export const identityLabels: Record<Identity, string> = {
  guest: '游客', user: '注册用户', banned: '封禁用户', admin: '管理员',
}
const storageKey = 'tenzor-session:' + (preview ? 'sandbox' : import.meta.env.VITE_API_BASE_URL?.trim())
type Ticket = { token: string, expires: number, key: string }
const invalidation = (key: string) => 'tenzor-revoked:' + key
function saved(): Ticket | undefined {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('tenzor-revoked:') && Number(localStorage.getItem(key)) < Date.now()) {
        localStorage.removeItem(key)
      }
    }
    const data = JSON.parse(sessionStorage.getItem(storageKey) || 'null')
    if (data && typeof data.token === 'string' && typeof data.key === 'string'
      && data.expires > Date.now() && !localStorage.getItem(invalidation(data.key))) return data
    sessionStorage.removeItem(storageKey)
  } catch { /* Storage may be unavailable. Keep the session in memory. */ }
}

export const useSession = defineStore('session', () => {
  const user = shallowRef<User>()
  const identity = computed<Identity>(() => !user.value ? 'guest'
    : user.value.status === 'banned' ? 'banned' : user.value.role)
  const guest = computed(() => !user.value)
  const name = computed(() => user.value?.nickname ?? '游客')
  const version = ref(0)
  const seenFeed = ref(false)
  const loginOpen = ref(false)
  const returning = ref(false)
  const unsaved = ref(false)
  const destination = ref('')
  const toast = ref('')
  let timer: ReturnType<typeof setTimeout>
  const message = computed({
    get: () => toast.value,
    set(value: string) {
      clearTimeout(timer)
      toast.value = value
      if (value) timer = setTimeout(() => { toast.value = '' }, 3100)
    },
  })
  onScopeDispose(() => clearTimeout(timer))
  const restoring = ref(false)
  const restoreError = ref('')
  let ticket = saved()
  let scope = new AbortController()
  let expiry: ReturnType<typeof setTimeout> | undefined
  let restoreTask: Promise<void> | undefined
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(storageKey) : null

  function askLogin(path = '') {
    if (!loginOpen.value) destination.value = path
    loginOpen.value = true
  }
  function rotate(next?: Ticket, account?: User) {
    clearTimeout(expiry)
    scope.abort()
    scope = new AbortController()
    ticket = next
    user.value = account
    version.value++
    try {
      if (next) sessionStorage.setItem(storageKey, JSON.stringify(next))
      else sessionStorage.removeItem(storageKey)
    } catch { /* Memory-only fallback. */ }
    if (next) schedule()
  }
  function end(broadcast = true) {
    const old = ticket
    if (old && broadcast) {
      channel?.postMessage(old.key)
      try { localStorage.setItem(invalidation(old.key), String(old.expires)) } catch { /* optional */ }
    }
    rotate()
    destination.value = ''
    loginOpen.value = false
    restoreError.value = ''
  }
  function expire() {
    end()
    message.value = '登录已过期，请重新登录。'
    askLogin()
  }
  function schedule() {
    if (!ticket) return
    const wait = ticket.expires - Date.now()
    if (wait <= 0) expire()
    else expiry = setTimeout(schedule, Math.min(wait, 2_147_000_000))
  }
  channel?.addEventListener('message', event => {
    if (ticket && event.data === ticket.key) end(false)
  })
  window.addEventListener('storage', event => {
    if (ticket && event.key === invalidation(ticket.key) && event.newValue) end(false)
  })
  let rechecking = false
  async function refreshAccess() {
    if (!ticket || !user.value || rechecking) return
    const current = ticket
    const previous = user.value
    rechecking = true
    try {
      const account = await currentUser(current.token, scope.signal)
      if (ticket !== current || user.value !== previous) return
      if (account.status !== previous.status || account.role !== previous.role) rotate(current, account)
      else if (account.ban_reason !== previous.ban_reason) user.value = account
    } catch (err) {
      if (ticket === current && asFailure(err).code === 40102) expire()
    } finally { rechecking = false }
  }
  function recheck() {
    if (!ticket) return
    if (ticket.expires <= Date.now()) return expire()
    try { if (localStorage.getItem(invalidation(ticket.key))) end(false) } catch { /* optional */ }
    if (!document.hidden) void refreshAccess()
  }
  window.addEventListener('pageshow', recheck)
  document.addEventListener('visibilitychange', recheck)

  function restore() {
    if (restoreTask) return restoreTask
    const current = ticket
    if (!current || user.value) return Promise.resolve()
    restoring.value = true
    restoreError.value = ''
    restoreTask = currentUser(current.token, scope.signal).then(account => {
      if (ticket === current) rotate(current, account)
    }).catch(error => {
      if (ticket !== current) return
      if (asFailure(error).code === 40102) end()
      else restoreError.value = '暂时无法确认账号，请检查网络后重试。'
    }).finally(() => {
      restoring.value = false
      restoreTask = undefined
    })
    return restoreTask
  }
  async function login(mode: 'login' | 'register', data: Credentials, signal: AbortSignal) {
    const result = await authenticate(mode, data, signal)
    signal.throwIfAborted()
    returning.value = !!destination.value
    if (ticket) end()
    rotate({ token: result.token, key: crypto.randomUUID(), expires: Date.now() + result.expires_in * 1000 }, result.user)
    loginOpen.value = false
    message.value = mode === 'register' ? '注册成功，已登录。' : '登录成功。'
  }
  function signOut() {
    if (unsaved.value && !window.confirm('退出登录会放弃未保存的修改，确定退出吗？')) return
    const previous = ticket
    end()
    if (previous) void logout(previous.token).catch(() => {})
    message.value = '已退出登录。'
  }

  // Explicit session lifetime for private requests. Stale responses cannot mutate a new session.
  async function call<T>(fn: (auth: Auth) => Promise<T>, signal?: AbortSignal): Promise<T> {
    const current = scope.signal
    const controller = new AbortController()
    const abort = () => controller.abort()
    current.addEventListener('abort', abort, { once: true })
    signal?.addEventListener('abort', abort, { once: true })
    try {
      signal?.throwIfAborted()
      const data = await fn({ token: ticket?.token, signal: controller.signal })
      controller.signal.throwIfAborted()
      return data
    } catch (err) {
      if (controller.signal.aborted) throw new RequestFailure('cancelled')
      const failure = asFailure(err)
      if (failure.code === 40102 && ticket) expire()
      if (failure.code === 40301 && user.value) user.value = { ...user.value, status: 'banned' }
      if (failure.code === 40301 || failure.code === 40302 && identity.value === 'admin') void refreshAccess()
      throw failure
    } finally {
      current.removeEventListener('abort', abort)
      signal?.removeEventListener('abort', abort)
    }
  }

  return { identity, version, guest, name, user, seenFeed, loginOpen, returning, unsaved, destination, message, restoreError,
    restoring, askLogin, login, signOut, end, restore, call }
})
