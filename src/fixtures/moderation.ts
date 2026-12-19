import type { Database } from './simulate'
import type { RequestOptions } from '../api/client'
import type { User, Reason } from '../api/forum'
import type { BatchAction, Target } from '../api/admin'
import { reasons } from '../api/community'
import { notify, type Community, type LocalReport } from './community'

type Entry = Database['posts'][number]
type Fail = (code: number, message: string) => never
const now = () => new Date().toISOString()
export function seedReports(db: Database) {
  db.reports = []
  for (const [type, id, owner] of [['post', 102, 4], ['comment', 14, 4], ['post', 102, 2],
    ['post', 101, 4], ['comment', 13, 2]] as const) {
    const target = (type === 'post' ? db.posts : db.discussion)?.find(row => row.id === id)
    if (!target || owner === target.owner) continue
    db.reports.push({ id: db.reports.length + 1, owner, target_type: type, target_id: id,
      post_id: 'post' in target ? target.post : id, status: 'pending', reason_code: 'other',
      target_excerpt: 'title' in target ? target.title : target.content,
      reason_detail: '本地审核示例，请核对上下文。', created_at: now() })
  }
}

export function finishReports(db: Community, type: string, id: number, action: string, note?: string) {
  let updated_count = 0
  for (const row of db.reports ?? []) {
    if (row.target_type !== type || row.target_id !== id || row.status !== 'pending') continue
    row.status = action === 'rejected' ? 'rejected' : 'handled'
    row.handled_at = now()
    row.handle_action = action
    row.handle_note = note
    updated_count++
  }
  return { updated_count }
}

function reportView(db: Database, row: LocalReport) {
  const target = (row.target_type === 'post' ? db.posts : db.discussion)?.find(p => p.id === row.target_id)
  const reporter = db.users.find(u => u.id === row.owner)
  return { ...row, reporter: reporter && { nickname: reporter.nickname },
    created_at: row.created_at ?? '本地早期记录',
    post_id: row.post_id ?? (target && ('post' in target ? target.post : target.id)),
    target_excerpt: row.target_excerpt ?? (target && ('title' in target ? target.title : target.content)) }
}
function flags(db: Database, post: Entry, change: { is_pinned?: boolean; is_locked?: boolean }) {
  if (typeof change.is_pinned === 'boolean' && change.is_pinned !== post.is_pinned) {
    post.is_pinned = change.is_pinned
    if (post.is_pinned) notify(db, post.owner, 'pin_post', '你的帖子已置顶', post.id, post.title)
  }
  if (typeof change.is_locked === 'boolean' && change.is_locked !== (post.status === 'locked')) {
    post.status = change.is_locked ? 'locked' : 'normal'
    if (change.is_locked) {
      notify(db, post.owner, 'lock_post', '你的帖子已锁定', post.id, post.title)
      finishReports(db, 'post', post.id, 'lock')
    }
  }
  return { is_pinned: post.is_pinned, is_locked: post.status === 'locked' }
}

export function adminRequest(db: Database, me: User, path: string, options: RequestOptions,
  project: (p: Entry) => object, fail: Fail) {
  const { params: q = {}, data } = options
  const id = Number(path.split('/').at(path.endsWith('/flags') ? -2 : 3))
  const reports = db.reports ?? []
  function paginate<T>(rows: T[]) {
    const page = Number(q.page)
    const page_size = Number(q.page_size)
    return { list: rows.slice((page - 1) * page_size, page * page_size), total: rows.length,
      page, page_size, has_more: page * page_size < rows.length }
  }
  const userRow = (u: User) => ({ id: u.id, nickname: u.nickname, avatar_url: u.avatar_url,
    role: u.role, student_no: u.student_no, status: u.status })
  if (path === '/admin/users') {
    const text = String(q.keyword ?? '').toLowerCase()
    return paginate(db.users.filter(u => (!q.status || q.status === u.status) &&
      (u.nickname.toLowerCase().includes(text) || u.student_no.includes(text))).map(userRow))
  }
  if (path.endsWith('/status')) {
    const user = db.users.find(u => u.id === id) ?? fail(40401, '用户不存在。')
    if (user.role === 'admin' || id === me.id) fail(40302, '不能修改管理员状态。')
    const { status, reason } = data as Pick<User, 'status'> & { reason?: string }
    const banned = status === 'banned'
    if (banned && !reason?.trim() || Array.from(reason ?? '').length > 200) fail(40001, '请检查原因。')
    user.status = status
    user.ban_reason = banned ? reason : null
    notify(db, user.id, banned ? 'ban_user' : 'unban_user', banned ? '账号已封禁' : '账号已解除封禁',
      undefined, '', undefined, undefined, false, reason)
    return userRow(user)
  }
  if (path === '/admin/posts') {
    const rows = db.posts.filter(p => (q.include_deleted || p.status !== 'deleted') && (!q.anonymous_only || p.is_anonymous))
      .map(p => {
        const related = reports.filter(r => r.target_type === 'post' && r.target_id === p.id)
        return { ...project(p), report_count: related.length, pending_report_count: related.filter(r => r.status === 'pending').length }
      })
    return paginate(rows.sort((a, b) => Number(!!b.pending_report_count) - Number(!!a.pending_report_count)))
  }
  if (path.endsWith('/flags')) {
    const post = db.posts.find(p => p.id === id && p.status !== 'deleted') ?? fail(40401, '帖子不存在。')
    return flags(db, post, data as Parameters<typeof flags>[2])
  }
  if (path === '/admin/reports') {
    return paginate(reports.filter(r => (!q.status || r.status === q.status) &&
      (!q.target_type || r.target_type === q.target_type) && (!q.target_id || r.target_id === q.target_id))
      .reverse().map(row => reportView(db, row)))
  }
  if (path.startsWith('/admin/reports/')) {
    const row = reports.find(r => r.id === id && r.status === 'pending') ?? fail(40401, '举报已处理，请刷新。')
    const { status, handle_note, apply_to_target } = data as LocalReport & { apply_to_target: boolean }
    if (!apply_to_target || !['handled', 'rejected'].includes(status) || Array.from(handle_note ?? '').length > 200)
      fail(40001, '请检查处理方式和备注。')
    return finishReports(db, row.target_type, row.target_id, status, handle_note)
  }
  if (path === '/admin/posts/batch') {
    const { action, ids, reason_code, reason_detail } = data as Reason & { action: BatchAction; ids: number[] }
    if (action === 'delete' && (!Object.hasOwn(reasons, reason_code) || reason_code === 'other' && !reason_detail?.trim()
      || Array.from(reason_detail ?? '').length > 200)) fail(40001, '请检查删除原因。')
    const failed = []
    for (const id of ids) {
      const post = db.posts.find(p => p.id === id && p.status !== 'deleted')
      if (!post) { failed.push({ id, code: 40401, message: '帖子已删除。' }); continue }
      if (action === 'delete') {
        post.status = 'deleted'
        finishReports(db, 'post', id, 'delete')
        if (post.owner !== me.id) notify(db, post.owner, 'delete_post', '你的帖子已删除', id, post.title,
          undefined, undefined, false, reason_detail || reasons[reason_code as keyof typeof reasons])
      } else flags(db, post, { is_locked: action === 'lock' })
    }
    return { success_count: ids.length - failed.length, failed }
  }
  if (path === '/admin/reveal-anonymous') {
    const { target_type, target_id } = data as Target
    const revealed_at = now()
    const target = (target_type === 'post' ? db.posts : db.discussion)?.find(p => p.id === target_id)
      ?? fail(40401, '内容不存在。')
    if (('post' in target ? db.posts.find(p => p.id === target.post)?.status : target.status) === 'deleted')
      fail(40401, '内容已删除。')
    if (!target.is_anonymous) fail(40906, '该内容非匿名发布。')
    const author = db.users.find(u => u.id === target.owner) ?? fail(40401, '用户不存在。')
    db.audits ??= []
    db.audits.push({ actor: me.id, target_type, target_id, time: revealed_at })
    return { user: { nickname: author.nickname, student_no: author.student_no, avatar_url: author.avatar_url }, revealed_at }
  }
  return fail(40401, '未知管理操作。')
}
