import { z } from 'zod'
import { request } from './client'
import { avatar, read, pageOf, type Auth } from './forum'
import { preview } from '../app/catalog'

export const reasons = { porn: '色情低俗', spam: '垃圾广告', abuse: '辱骂攻击', illegal: '违法犯罪',
  misinformation: '时政不实信息', rights: '侵犯权益', other: '其他' }
export type Report = {
  target_type: 'post' | 'comment'
  target_id: number
  reason_code: keyof typeof reasons
  reason_detail?: string
}
const id = z.number().int().positive()
const count = z.number().int().nonnegative()
const report = z.object({ id, status: z.string() })
export const createReport = (data: Report, auth: Auth) =>
  request('/reports', read(report), { ...auth, method: 'POST', data })

export const categories = { like: '点赞', reply: '回复', system: '通知' }
export type Category = keyof typeof categories
export function category(raw: unknown): Category {
  return raw === 'system' || raw === 'reply' ? raw : 'like'
}
const notice = z.object({
  id, type: z.enum(['like', 'reply', 'system']), action: z.string(), title: z.string(),
  actors: z.array(z.object({ nickname: z.string(), avatar_url: avatar })).nullish().transform(items => items?.slice(0, 2) ?? []),
  actor_count: count.nullish(), excerpt: z.string().nullish(), reason: z.string().nullish(),
  is_read: z.boolean(), created_at: z.string(),
  target: z.object({
    type: z.string(), post_id: id.nullish(), comment_id: id.nullish(), is_deleted: z.boolean().optional(),
  }).nullish(),
})
const counts = z.object({ total: count, like: count, reply: count, system: count })
export type Notice = z.infer<typeof notice>
export type MarkRead = { ids: number[]; type?: never } | { type: Category; ids?: never } | { type?: never; ids?: never }
export const getNotices = (type: Category, page: number, auth: Auth) =>
  request('/notifications', read(pageOf(notice)), { ...auth, params: { type, page, page_size: preview ? 4 : 20 } })
export const markRead = (data: MarkRead, auth: Auth) =>
  request('/notifications', read(z.object({ updated_count: count })), { ...auth, method: 'PATCH', data })
export const unreadCounts = (auth: Auth) => request('/notifications/unread-count', read(counts), auth)
