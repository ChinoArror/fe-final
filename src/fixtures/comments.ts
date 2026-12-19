import type { RequestOptions } from '../api/client'
import { notify, type Community } from './community'
import { finishReports } from './moderation'
import type { CommentInput, User } from '../api/forum'

interface Entry extends CommentInput {
  id: number
  owner: number
  post: number
  created_at: string
  likes: number[]
}
export type LocalComment = Entry
type LocalPost = { id: number; status: string; comments: number; owner: number; title: string }
type LocalData = Community & { posts: LocalPost[]; users: User[]; discussion?: Entry[] }
type Fail = (code: number, message: string) => never

// Keep the existing preview database and its published totals on first use.
export function seed(posts: LocalPost[]) {
  const rows: Entry[] = []
  const topics: Record<number, string[]> = {
    101: ['想参加，集合点在东门里面吗？', '记得提前看一下天气。', '我可以带一套急救包。'],
    102: ['图书馆二楼靠窗那排有插座。', '我刚从那边回来，还有空位。', '周末也开吗？', '周末要早点去。'],
    103: ['这个方法很适合整理错题。', '我也试过按章节整理。', '想知道你怎么安排复习时间。'],
    104: ['伞柄上有蓝色贴纸吗？', '我去问问室友。'],
    106: ['最后一张的颜色真好看！', '是傍晚六点拍的吗？', '想知道具体在哪个位置。'],
    107: ['算我一个！', '手机也可以吗？', '在哪里集合？'],
    108: ['还在吗？', '想看看灯打开的效果。', '可以晚上取吗？'],
  }
  const notes = ['我也很喜欢。', '谢谢分享！', '同问。', '我也是这么想的。', '期待后续。', '周末去看看。',
    '上次也碰到过。', '好主意。', '可以一起吗？', '收到，谢谢！', '我去试试。', '有道理。']
  for (const post of posts) {
    const texts = topics[post.id] ?? []
    const sizes = post.comments >= 20 ? [5, 3, 4, 5] : [Math.min(5, post.comments - 1)]
    let root = 0
    let left = 0
    let group = 0
    for (let i = 0; i < post.comments; i++) {
      const id = rows.length + 1
      const parent_id = left ? root : undefined
      if (!left) {
        root = id
        left = sizes[group++] ?? 0
      } else left--
      rows.push({
        id, owner: [4, 1, 3][i % 3]!, post: post.id, parent_id,
        reply_to_comment_id: parent_id && id > root + 1 && i % 2 === 0 ? id - 1 : undefined,
        created_at: new Date(Date.UTC(2026, 11, 16, 9, Math.floor(i / 2))).toISOString(),
        is_anonymous: i % 4 === 1, likes: i % 2 ? [4] : [],
        content: texts[i] ?? notes[(i + group) % notes.length]!,
      })
    }
  }
  if (posts.some(p => p.id === 105 && p.status === 'deleted')) {
    rows.push({ id: rows.length + 1, owner: 1, post: 105, created_at: '2026-12-15T07:00:00Z',
      content: '谢谢分享，问题解决了。', is_anonymous: false, likes: [] })
  }
  return rows
}

export function personalRows(db: LocalData, me: User, page: number, page_size: number) {
  const rows = db.discussion ??= seed(db.posts)
  const own = rows.filter(r => !r.parent_id && r.owner === me.id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id)
  const list = own.slice((page - 1) * page_size, page * page_size).map(row => {
    const post = db.posts.find(p => p.id === row.post)
    return { ...row, like_count: row.likes.length, reply_count: rows.filter(r => r.parent_id === row.id).length,
      post: { id: row.post, title: row.post === 103 ? undefined : post?.title, is_deleted: !post || post.status === 'deleted' } }
  })
  return { list, total: own.length, page, page_size, has_more: page * page_size < own.length }
}

export function simulateComments(db: LocalData, me: User | undefined, kind: string, id: number,
  action: string | undefined, options: RequestOptions, fail: Fail) {
  const { method = 'GET', params = {} } = options
  const rows = db.discussion ??= seed(db.posts)
  const target = kind === 'comments' ? rows.find(row => row.id === id) : undefined
  const postId = kind === 'posts' ? id : target?.post
  const post = db.posts.find(p => p.id === postId && (p.status !== 'deleted' || method === 'DELETE' && !action && target?.owner === me?.id))
    ?? fail(40401, '帖子或评论已删除。')
  const mine = (row: Entry) => row.owner === me?.id
  const admin = me?.role === 'admin'
  function author(row: Entry) {
    return row.is_anonymous ? { id: 0, nickname: '匿名用户 #' + (row.id % 9000 + 1000) }
      : { id: row.owner, nickname: db.users.find(u => u.id === row.owner)!.nickname,
          avatar_url: db.users.find(u => u.id === row.owner)?.avatar_url }
  }
  function project(row: Entry) {
    const to = rows.find(r => r.id === row.reply_to_comment_id)
    return {
      id: row.id, created_at: row.created_at, content: row.content, author: author(row),
      is_anonymous: row.is_anonymous, is_author: mine(row), is_liked: !!me && row.likes.includes(me.id),
      like_count: row.likes.length, permissions: {
        can_delete: me?.status === 'normal' && (mine(row) || admin), can_report: !!me && !mine(row),
      },
      reply_to: to && { comment_id: to.id, nickname: author(to).nickname, is_anonymous: to.is_anonymous },
    }
  }
  const inPost = rows.filter(r => r.post === post.id)
  const children = (parent?: number) => inPost.filter(r => r.parent_id === parent)
  if (method === 'GET') {
    if (target?.parent_id) fail(40001, '请使用顶层评论查看回复。')
    const page = Number(params.page)
    const page_size = Number(params.page_size)
    const all = children(target?.id)
    const list = all.slice((page - 1) * page_size, page * page_size).map(row => {
      if (target) return project(row)
      const replies = children(row.id)
      return { ...project(row), replies: replies.slice(0, 3).map(project),
        reply_count: replies.length, has_more_replies: replies.length > 3 }
    })
    return { list, page, page_size, total: all.length, has_more: page * page_size < all.length }
  }
  if (!me) return fail(40102, '请先登录。')
  if (me.status === 'banned') return fail(40301, '账号已封禁。')
  if (target && !action && method === 'DELETE') {
    if (!mine(target) && !admin) fail(40302, '没有删除权限。')
    if (admin && !mine(target) && (!params.reason_code ||
      params.reason_code === 'other' && !String(params.reason_detail ?? '').trim())) fail(40001, '请填写删除原因。')
    db.discussion = rows.filter(r => r.id !== id && r.parent_id !== id)
    for (const row of rows) {
      if (row.id === id || row.parent_id === id) finishReports(db, 'comment', row.id, 'delete')
    }
    const deleted_count = rows.length - db.discussion.length
    post.comments = Math.max(0, post.comments - deleted_count)
    if (admin && !mine(target)) notify(db, target.owner, 'delete_comment', '你的评论已删除', post.id,
      target.content, undefined, target.id, false, String(params.reason_detail || params.reason_code))
    return { deleted_count, comment_count: post.comments }
  }
  if (post.status === 'locked') fail(40304, '帖子已锁定。')
  if (target && action === 'like') {
    target.likes = target.likes.filter(uid => uid !== me.id)
    if (method === 'PUT') {
      target.likes.push(me.id)
      notify(db, target.owner, 'like_comment', '点赞了你的评论', post.id, target.content, me, target.id)
    }
    return project(target)
  }
  const data = options.data as CommentInput
  if (!data.content.trim() || Array.from(data.content).length > 500) fail(40001, '评论需要 1 至 500 字。')
  if (data.parent_id && !inPost.some(r => r.id === data.parent_id && !r.parent_id)) fail(40401, '该楼已删除。')
  if (data.reply_to_comment_id && (!data.parent_id ||
    !inPost.some(r => r.id === data.reply_to_comment_id && r.parent_id === data.parent_id))) fail(40401, '回复对象已删除。')
  const row: Entry = { ...data, id: Math.max(Date.now(), (rows.at(-1)?.id ?? 0) + 1),
    post: post.id, created_at: new Date().toISOString(), likes: [], owner: me.id }
  rows.push(row)
  const recipient = inPost.find(r => r.id === (row.reply_to_comment_id ?? row.parent_id))
  notify(db, recipient?.owner ?? post.owner, recipient ? 'reply_comment' : 'reply_post',
    recipient ? '回复了你的评论' : '评论了你的帖子', post.id, row.content, me, row.id, row.is_anonymous)
  return { comment: project(row), comment_count: ++post.comments }
}
