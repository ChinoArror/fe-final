import type { MarkRead, Notice, Report } from '../api/community'
import { reasons } from '../api/community'
import type { RequestOptions } from '../api/client'
import type { User } from '../api/forum'

type Message = Notice & { owner: number; actorIds?: number[] }
export type LocalReport = Report & {
  owner: number; status: string; id: number; created_at?: string; target_excerpt?: string; post_id?: number
  handled_at?: string; handle_action?: string; handle_note?: string
}
export interface Community {
  reports?: LocalReport[]
  audits?: { actor: number; target_type: string; target_id: number; time: string }[]
  messages?: Message[]
}
type Target = { id: number; owner: number; status?: string; post?: number; title?: string; content?: string }
type Fail = (code: number, message: string) => never

function examples(): Message[] {
  const rows: Array<[Notice['type'], string, string, number?, number?]> = [
    ['like', 'like_post', '点赞了你的帖子', 102],
    ['like', 'like_comment', '点赞了你的评论', 103, 14],
    ['like', 'favorite_post', '收藏了你的帖子', 106],
    ['reply', 'reply_post', '评论了你的帖子', 102, 9],
    ['reply', 'reply_comment', '回复了你的评论', 103, 15],
    ['system', 'pin_post', '你的帖子已置顶', 101],
    ['system', 'lock_post', '你的帖子已锁定', 101],
    ['system', 'delete_comment', '你的评论已删除'],
    ['system', 'delete_post', '你的帖子已删除'],
    ['system', 'unban_user', '账号已解除封禁'],
    ['system', 'ban_user', '曾封禁你的账号'],
  ]
  return rows.map(([type, action, title, post_id, comment_id], i) => ({
    id: i + 1, owner: 1, type, action, title, is_read: i > 6,
    created_at: new Date(Date.UTC(2026, 11, 17, 18 - i)).toISOString(),
    actors: type === 'system' ? [] : i ? [{ nickname: '南风' }] : [{ nickname: '南风' }, { nickname: '青禾' }],
    actor_count: type === 'system' ? 0 : i ? 1 : 4,
    excerpt: ['晚课结束后哪里还能自习？', '我也试过按章节整理。', '傍晚在湖边看到了晚霞',
      '图书馆二楼靠窗那排有插座。', '想知道你怎么安排复习时间。', '周末有人一起去秦岭徒步吗？',
      '周末有人一起去秦岭徒步吗？', '已删除的评论', '已删除的帖子'][i],
    reason: action.startsWith('delete_') || action === 'ban_user' ? '该内容违反社区规范。' : undefined,
    target: post_id ? { type: comment_id ? 'comment' : 'post', post_id, comment_id }
      : action.endsWith('_user') ? { type: 'account' } : null,
  }))
}
export function notify(db: Community, owner: number, action: string, title: string, post_id: number | undefined,
  excerpt: string, actor?: User, comment_id?: number, anonymous = false, reason?: string) {
  if (actor?.id === owner) return
  const messages = db.messages ??= examples()
  const type = !actor ? 'system' : action.startsWith('reply_') ? 'reply' : 'like'
  const existing = type === 'like' && messages.find(m => m.owner === owner && m.action === action &&
    m.target?.post_id === post_id && m.target?.comment_id === comment_id && m.actorIds)
  const actorIds = actor ? [actor.id, ...(existing ? existing.actorIds ?? [] : []).filter(id => id !== actor.id)] : []
  const actors: Notice['actors'] = actor ? [{ nickname: anonymous ? '匿名用户' : actor.nickname,
    avatar_url: anonymous ? undefined : actor.avatar_url }] : []
  if (existing) {
    messages.splice(messages.indexOf(existing), 1)
    const previous = existing.actors.find((_, i) => existing.actorIds?.[i] !== actor?.id)
    if (previous) actors.push(previous)
  }
  messages.unshift({ owner, action, title, type, actors, actorIds, actor_count: actorIds.length,
    id: Math.max(Date.now(), (messages[0]?.id ?? 0) + 1), created_at: new Date().toISOString(),
    excerpt: Array.from(excerpt).slice(0, 90).join(''), reason, is_read: false,
    target: { type: !post_id ? 'account' : comment_id ? 'comment' : 'post', post_id, comment_id } })
}

export function communityRequest(db: Community & { posts: Target[]; discussion?: Target[] },
  me: User, path: string, options: RequestOptions, fail: Fail) {
  if (path === '/reports') {
    const data = options.data as Report
    const target = (data.target_type === 'post' ? db.posts : db.discussion)?.find(r => r.id === data.target_id)
    if (!target || target.status === 'deleted' || target.post && db.posts.find(p => p.id === target.post)?.status === 'deleted') {
      return fail(40401, '内容已删除。')
    }
    if (target.owner === me.id) fail(40302, '无法举报自己的内容。')
    if (!Object.hasOwn(reasons, data.reason_code) || Array.from(data.reason_detail ?? '').length > 200) fail(40001, '请检查举报原因和说明。')
    const reports = db.reports ??= []
    if (reports.some(r => r.owner === me.id && r.target_type === data.target_type &&
      r.target_id === target.id && r.status === 'pending')) fail(40905, '这条举报正在处理中。')
    const record = { ...data, owner: me.id, status: 'pending', id: reports.length + 1,
      created_at: new Date().toISOString(), post_id: target.post ?? target.id,
      target_excerpt: (target.title || target.content)?.slice(0, 100) }
    reports.push(record)
    return record
  }
  const messages = (db.messages ??= examples()).filter(m => m.owner === me.id)
  if (path === '/notifications/unread-count') {
    const counts = { total: 0, like: 0, reply: 0, system: 0 }
    for (const m of messages) if (!m.is_read) { counts.total++; counts[m.type]++ }
    return counts
  }
  if (options.method === 'PATCH') {
    const { ids, type } = options.data as MarkRead
    let updated_count = 0
    for (const m of messages) {
      if (m.is_read || ids && !ids.includes(m.id) || type && m.type !== type) continue
      m.is_read = true
      updated_count++
    }
    return { updated_count }
  }
  const { type, page, page_size } = options.params as { type: string; page: number; page_size: number }
  const all = messages.filter(m => m.type === type)
  const list = all.slice((page - 1) * page_size, page * page_size).map(m => {
    const target = m.target
    if (!target?.post_id) return m
    const gone = db.posts.find(p => p.id === target.post_id)?.status === 'deleted'
      || !!(target.comment_id && db.discussion && !db.discussion.some(c => c.id === target.comment_id))
    return { ...m, target: { ...target, is_deleted: gone } }
  })
  return { list, page, page_size, total: all.length, has_more: page * page_size < all.length }
}
