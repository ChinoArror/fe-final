// This module is reachable only through the DEV branch in the HTTP client.
// IndexedDB is the local sample database, never a fallback for remote API failures.
import { del, get, set, update } from 'idb-keyval'
import { RequestFailure, type RequestOptions } from '../api/client'
import type { User, Picture, PostInput } from '../api/forum'
import { samples } from './catalog'
import { personalRows, simulateComments, seed as seedComments, type LocalComment } from './comments'
import { adminRequest, finishReports, seedReports } from './moderation'
import { communityRequest, notify, type Community } from './community'

type LocalUser = User & { hash?: string, salt?: string }
type Entry = PostInput & {
  id: number, owner: number, created_at: string, status: string, is_pinned: boolean,
  views: number, comments: number, likes: number, likedBy: number[], savedBy: number[],
  savedAt?: Record<number, number>
}
export type Database = Community & { boards: typeof samples.boards, users: LocalUser[], posts: Entry[], discussion?: LocalComment[] }
const key = 'tenzor-preview-v2'
const people = ['小林', '小夏', '青禾', '南风']

function seed(): Database {
  const users: LocalUser[] = people.map((nickname, i) => ({
    id: i + 1, nickname, avatar_url: '', student_no: String(i + 1).padStart(11, '0'),
    role: i === 2 ? 'admin' : 'user', status: i === 1 ? 'banned' : 'normal',
  }))
  const posts: Entry[] = samples.posts.map(p => ({
    id: p.id, owner: samples.ownPostIds.includes(p.id) ? 1 : p.id === 104 ? 3 : 4,
    title: p.title, content: p.content, board_id: p.board.id, is_anonymous: p.anonymous,
    images: p.images.map(image => ({ url: image.url || '/missing-sample-photo.jpg' })),
    created_at: p.time, is_pinned: p.pinned, status: p.status,
    views: p.views, comments: p.comments, likes: p.likes, likedBy: [], savedBy: [],
  }))
  const [ridge, lake, sunset] = posts[0]!.images
  for (const [index, title] of ['傍晚在湖边看到了晚霞', '有没有人想一起练摄影？', '九成新的台灯，东区自取'].entries()) {
    posts.push({ ...posts[2]!, id: 106 + index, owner: index === 0 ? 1 : 4, title, board_id: [3, 6, 2][index]!,
      content: ['分享今天散步时拍的几张照片。', '周日下午一起去校园里走走，手机相机都可以。', '三档亮度可调，带电源线。'][index]!,
      images: [[lake!, sunset!, ridge!, lake!], [ridge!, lake!], []][index]!, created_at: '周一 17:40',
      likedBy: [], savedBy: [] })
  }
  const db: Database = { boards: samples.boards, users, posts, discussion: seedComments(posts) }
  seedReports(db)
  return db
}

function fail(code: number, message: string): never {
  throw new RequestFailure('business', Math.floor(code / 100), code, new Map(), undefined, message)
}

async function hash(password: string, salt: string) {
  const encoder = new TextEncoder()
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 120000, salt: encoder.encode(salt),
  }, material, 256)
  return Array.from(new Uint8Array(bits)).join('-')
}

async function auth(path: string, options: RequestOptions) {
  const { student_no, password } = options.data as { student_no: string, password: string }
  const db: Database = await get(key) ?? seed()
  let user = db.users.find(u => u.student_no === student_no)
  if (path === '/auth/register') {
    if (user) fail(40901, '该学号已注册')
    const salt = crypto.randomUUID()
    const verifier = await hash(password, salt)
    options.signal?.throwIfAborted()
    await update<Database>(key, value => {
      const data = value ?? seed()
      if (data.users.some(u => u.student_no === student_no)) fail(40901, '该学号已注册')
      user = { id: data.users.length + 1, student_no, nickname: '用户' + student_no.slice(-6),
        role: 'user', status: 'normal', salt, hash: verifier }
      data.users.push(user)
      return data
    })
  } else if (!user || (user.hash ? await hash(password, user.salt!) !== user.hash : password !== 'sample')) {
    fail(40101, '学号或密码错误')
  }
  const token = crypto.randomUUID()
  await set('preview-token:' + token, user!.id)
  return { user, token, expires_in: 86400 }
}

function upload(options: RequestOptions): Promise<Picture> {
  const file = (options.data as FormData).get('file') as File
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ url: String(reader.result) })
    reader.onerror = () => reject(new RequestFailure('invalidResponse'))
    reader.onabort = () => reject(new RequestFailure('cancelled'))
    reader.onprogress = e => options.progress?.(Math.round(e.loaded / file.size * 100))
    options.signal?.addEventListener('abort', () => reader.abort(), { once: true })
    reader.readAsDataURL(file)
  })
}

export async function simulate(path: string, options: RequestOptions) {
  options.signal?.throwIfAborted()
  if (path === '/auth/logout') return del('preview-token:' + options.token)
  if (path.startsWith('/auth/')) return auth(path, options)
  const uid = options.token ? await get<number>('preview-token:' + options.token) : undefined
  if (options.token && !uid) fail(40102, '登录已过期')
  if (path === '/files/images' && uid) return upload(options)
  const { method = 'GET', params: query = {} } = options
  let output: unknown
  // Serialize mutations, including the view counter, across tabs.
  await update<Database>(key, value => {
    options.signal?.throwIfAborted()
    const db = value ?? seed()
    const me = db.users.find(u => u.id === uid)
    const admin = me?.role === 'admin'
    const active = me?.status === 'normal'
    function project(p: Entry, full = false) {
      const author = db.users.find(u => u.id === p.owner)!
      const mine = uid === p.owner
      return {
        id: p.id, board: db.boards.find(b => b.id === p.board_id), title: p.title,
        summary: p.content.slice(0, 100), content: full ? p.content : undefined,
        images: full ? p.images : p.images.slice(0, 3), image_count: p.images.length,
        is_anonymous: p.is_anonymous, is_pinned: p.is_pinned, status: p.status, created_at: p.created_at,
        author: p.is_anonymous && path !== '/users/me/posts' ? { id: 0, nickname: '匿名用户 #' + (1845 + p.id) } :
          { id: author.id, nickname: author.nickname, avatar_url: author.avatar_url },
        favorited_at: uid && p.savedAt?.[uid] ? new Date(p.savedAt[uid]).toISOString() : undefined,
        is_author: mine, permissions: { can_edit: mine && active, can_delete: (mine && active) || admin, can_report: !!me && !mine,
          can_pin: admin, can_lock: admin, can_reveal: admin && p.is_anonymous },
        view_count: p.views, like_count: p.likes + p.likedBy.length, comment_count: p.comments,
        is_liked: !!uid && p.likedBy.includes(uid), favorite_count: p.savedBy.length,
        is_favorited: !!uid && p.savedBy.includes(uid),
      }
    }
    function respond() {
      if (path.startsWith('/admin/') || path.endsWith('/flags')) {
        if (!me) return fail(40102, '请先登录。')
        if (!admin || !active) return fail(40302, '仅管理员可以使用。')
        db.discussion ??= seedComments(db.posts)
        if (!db.reports) seedReports(db)
        return adminRequest(db, me, path, options, project, fail)
      }
      if (path === '/reports' || path.startsWith('/notifications')) {
        if (!me) return fail(40102, '请先登录。')
        return communityRequest(db, me, path, options, fail)
      }
      if (path === '/users/me' && method === 'PATCH') {
        if (!me) return fail(40102, '请先登录。')
        const { nickname, bio, avatar_url } = options.data as Partial<User>
        if (nickname === undefined && bio === undefined && avatar_url === undefined) fail(40001, '请填写要修改的资料。')
        if (Array.from(bio ?? '').length > 50) fail(40001, '签名最多 50 字。')
        if (nickname !== undefined) {
          const size = Array.from(nickname.trim()).length
          if (size < 2 || size > 20) fail(40001, '昵称需要 2–20 个字。')
          if (db.users.some(u => u.id !== me.id && u.nickname === nickname)) fail(40904, '该昵称已被使用。')
          me.nickname = nickname
        }
        if (bio !== undefined) me.bio = bio
        if (avatar_url !== undefined) me.avatar_url = avatar_url
        return me
      }
      if (path === '/users/me/comments') {
        if (!me) return fail(40102, '请先登录。')
        return personalRows(db, me, Number(query.page), Number(query.page_size))
      }
      if (path === '/users/me') return me ?? fail(40102, '登录已过期')
      if (path === '/boards' && method === 'GET') return { list: db.boards }
      if (path === '/posts' && method === 'GET' || path.startsWith('/users/me/')) {
        if (!me && (query.keyword || path !== '/posts')) fail(40102, '请先登录')
        const keyword = String(query.keyword ?? '')
        const list = db.posts.filter(p => {
          if (path === '/users/me/posts') return p.owner === uid
          if (p.status === 'deleted') return false
          if (path === '/users/me/favorites') return !!uid && p.savedBy.includes(uid)
          return (!query.board_id || p.board_id === query.board_id)
            && (p.title.includes(keyword) || p.content.includes(keyword))
        })
        if (path === '/posts') list.sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned))
        if (path === '/users/me/favorites' && uid) {
          list.sort((a, b) => (b.savedAt?.[uid] ?? 0) - (a.savedAt?.[uid] ?? 0))
        }
        const page = Number(query.page ?? 1)
        const size = Number(query.page_size ?? 20)
        return { list: list.slice((page - 1) * size, page * size).map(p => project(p)),
          total: list.length, page, page_size: size, has_more: page * size < list.length }
      }
      const [, kind, rawId, action] = path.split('/')
      const id = Number(rawId)
      if (kind === 'comments' || (kind === 'posts' && action === 'comments')) {
        return simulateComments(db, me, kind, id, action, options, fail)
      }
      if (kind === 'posts' && method === 'GET') {
        const entry = db.posts.find(p => p.id === id && p.status !== 'deleted')
        if (!entry) fail(40401, '帖子不存在')
        entry.views++
        return project(entry, true)
      }
      if (!me) fail(40102, '请先登录')
      if (!active) fail(40301, '账号已封禁')
      if (kind === 'boards') {
        if (method === 'POST') {
          const { name } = options.data as { name: string }
          if (db.boards.some(b => b.name === name)) fail(40902, '板块名称已存在')
          const board = { id: Date.now(), name }
          db.boards.push(board)
          return board
        }
        if (!admin) fail(40302, '没有权限')
        if (db.posts.some(p => p.board_id === id)) fail(40903, '该板块下仍有帖子，无法删除。')
        db.boards = db.boards.filter(b => b.id !== id)
        return null
      }
      const data = options.data as PostInput
      if (method === 'POST' || (method === 'PUT' && !action)) {
        if (!db.boards.some(b => b.id === data.board_id)) fail(40401, '所选板块不存在')
      }
      if (path === '/posts' && method === 'POST') {
        const entry: Entry = { ...data, id: Date.now(), created_at: new Date().toISOString(), owner: me.id,
          is_pinned: false, status: 'normal', views: 0, comments: 0, likes: 0, likedBy: [], savedBy: [] }
        db.posts.unshift(entry)
        return project(entry, true)
      }
      const entry = db.posts.find(p => p.id === id && p.status !== 'deleted')
      if (!entry) fail(40401, '帖子不存在')
      if (action) {
        if (entry.status === 'locked') fail(40304, '帖子已锁定')
        const ids = action === 'like' ? entry.likedBy : entry.savedBy
        const index = ids.indexOf(me.id)
        if (method === 'PUT' && index < 0) {
          ids.push(me.id)
          notify(db, entry.owner, action + '_post', action === 'like' ? '点赞了你的帖子' : '收藏了你的帖子',
            entry.id, entry.title, me)
          if (action === 'favorite') {
            entry.savedAt ??= {}
            entry.savedAt[me.id] = Date.now()
          }
        }
        if (method === 'DELETE' && index >= 0) {
          ids.splice(index, 1)
          if (action === 'favorite' && entry.savedAt) delete entry.savedAt[me.id]
        }
        return project(entry)
      }
      if (method === 'DELETE') {
        if (entry.owner !== me.id && !admin) fail(40302, '没有权限')
        if (admin && !query.reason_code) fail(40001, '请选择删除原因')
        if (admin && query.reason_code === 'other' && !String(query.reason_detail ?? '').trim()) {
          fail(40001, '请填写具体原因')
        }
        entry.status = 'deleted'
        finishReports(db, 'post', entry.id, 'delete')
        if (admin && entry.owner !== me.id) notify(db, entry.owner, 'delete_post', '你的帖子已删除',
          entry.id, entry.title, undefined, undefined, false, String(query.reason_detail || query.reason_code))
        return null
      }
      if (entry.owner !== me.id) fail(40302, '只有作者可以编辑')
      Object.assign(entry, data)
      return project(entry, true)
    }
    output = respond()
    return db
  })
  return output
}
