import { z } from 'zod'
import { request, RequestFailure } from './client'
import { avatar, pageOf, post, read, sanitize, type Auth, type Reason } from './forum'
import type { Report } from './community'

const id = z.number().int().positive()
const count = z.number().int().nonnegative()
const person = z.object({ nickname: z.string(), student_no: z.string(), avatar_url: avatar })
const user = person.extend({
  id, role: z.enum(['user', 'admin']), status: z.enum(['normal', 'banned']), created_at: z.string().nullish(),
})
const review = z.preprocess(sanitize, post.extend({ report_count: count, pending_report_count: count }))
const report = z.object({
  id, target_id: id, target_type: z.enum(['post', 'comment']), post_id: id.nullish(),
  status: z.enum(['pending', 'handled', 'rejected']), reason_code: z.string(), reason_detail: z.string().nullish(),
  reporter: z.object({ nickname: z.string() }).nullish(), target_excerpt: z.string().nullish(),
  created_at: z.string(), handled_at: z.string().nullish(), handle_action: z.string().nullish(), handle_note: z.string().nullish(),
})
const flags = z.object({ is_locked: z.boolean(), is_pinned: z.boolean() })
const batch = z.object({
  success_count: count, failed: z.array(z.object({ id, code: z.number(), message: z.string() })).nullish().transform(rows => rows ?? []),
})
const identity = z.object({ user: person, revealed_at: z.string() })
export type AdminUser = z.infer<typeof user>
export type AdminPost = z.infer<typeof review>
export type AdminReport = z.infer<typeof report>
export type Target = Pick<Report, 'target_type' | 'target_id'>
export type BatchAction = 'delete' | 'lock' | 'unlock'
export type FlagChange = { is_locked: boolean; is_pinned?: never } | { is_pinned: boolean; is_locked?: never }
export type ReportFilter = Partial<Target> & { status: AdminReport['status'] }

export const listUsers = (params: { keyword?: string; status?: AdminUser['status']; page: number }, auth: Auth) =>
  request('/admin/users', read(pageOf(user)), { ...auth, params: { ...params, page_size: 20 } })
export const setUserStatus = (uid: number, status: AdminUser['status'], reason: string | undefined, auth: Auth) =>
  request(`/admin/users/${uid}/status`, read(user), { ...auth, method: 'PATCH', data: { status, reason } })
export const listReview = (params: { include_deleted: boolean; anonymous_only: boolean; page: number; page_size?: number }, auth: Auth) =>
  request('/admin/posts', read(pageOf(review)), { ...auth, params: { page_size: 20, ...params } })
export const setFlags = (postId: number, change: FlagChange, auth: Auth) =>
  request(`/posts/${postId}/flags`, read(flags), { ...auth, method: 'PATCH', data: change })
export const listReports = (params: ReportFilter & { page: number }, auth: Auth) =>
  request('/admin/reports', read(pageOf(report)), { ...auth, params: { ...params, page_size: 20 } })
export const resolveReport = (reportId: number, status: 'handled' | 'rejected', note: string | undefined, auth: Auth) =>
  request(`/admin/reports/${reportId}`, read(z.object({ updated_count: count })), {
    ...auth, method: 'PATCH', data: { status, handle_note: note, apply_to_target: true },
  })
export async function batchPosts(ids: number[], action: BatchAction, reason: Reason | undefined, auth: Auth) {
  if (!ids.length || ids.length > 100 || new Set(ids).size !== ids.length || !ids.every(n => Number.isSafeInteger(n) && n > 0))
    throw new RequestFailure('business', 400, 40001, undefined, undefined, '请选择 1–100 个不同的帖子。')
  const result = await request('/admin/posts/batch', read(batch), {
    ...auth, method: 'POST', data: { ids, action, ...(action === 'delete' ? reason : {}) },
  })
  const failed = new Set(result.failed.map(row => row.id))
  if (failed.size !== result.failed.length || result.success_count + failed.size !== ids.length ||
    result.failed.some(row => !ids.includes(row.id))) throw new RequestFailure('invalidResponse')
  return result
}
export const reveal = ({ target_type, target_id }: Target, auth: Auth) =>
  request('/admin/reveal-anonymous', read(identity), { ...auth, method: 'POST', data: { target_type, target_id } })
