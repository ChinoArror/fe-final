import { z } from 'zod'
import { request, RequestFailure, type RequestOptions } from './client'
import { catalog, preview } from '../app/catalog'

const id = z.number().int().positive()
const board = z.object({ id, name: z.string() })
const imageUrl = z.string().trim().min(1).refine(value => {
  if (preview && value.startsWith('data:')) {
    if (/^data:image\/(?:jpeg|png|webp|gif);base64,/i.test(value)) return true
    // Vite inlines the bundled sample SVGs. Trust only exact assets, including stored copies.
    return catalog.posts.some(post => post.images.some(image => image.url === value))
  }
  try {
    const url = new URL(value, location.href)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
  } catch { return false }
})
export const avatar = imageUrl.optional().catch(undefined)
const optionalNumber = z.number().nullish().transform(value => value ?? undefined)
const flag = z.boolean().nullish().transform(value => value === true)
const user = z.object({
  id, nickname: z.string(), avatar_url: avatar, student_no: z.string(),
  role: z.enum(['user', 'admin']), status: z.enum(['normal', 'banned']),
  bio: z.string().nullish(), ban_reason: z.string().nullish(),
})
const login = z.object({ token: z.string().min(1), expires_in: z.number().positive(), user })
export const picture = z.object({ url: imageUrl, width: optionalNumber.optional(), height: optionalNumber.optional() })
const permissions = z.object({
  can_edit: flag, can_delete: flag, can_report: flag, can_pin: flag, can_lock: flag, can_reveal: flag,
}).nullish().transform(value => value ?? {
  can_edit: false, can_delete: false, can_report: false, can_pin: false, can_lock: false, can_reveal: false,
})
export const post = z.object({
  id, title: z.string(), board, created_at: z.string(), is_anonymous: z.boolean(),
  favorited_at: z.string().nullish(),
  author: z.object({ id: z.number(), nickname: z.string(), avatar_url: avatar }),
  images: z.array(picture).nullish().transform(list => list ?? []),
  image_count: optionalNumber, summary: z.string().nullish(), content: z.string().optional(),
  is_pinned: flag, status: z.enum(['normal', 'locked', 'deleted']).default('normal'),
  is_liked: flag, is_favorited: flag,
  like_count: optionalNumber, comment_count: optionalNumber,
  favorite_count: optionalNumber, view_count: optionalNumber,
  is_author: flag, permissions,
})

type RawPost = z.infer<typeof post>
// Strip public anonymous identities before parsing or caching even malformed author fields.
export function sanitize(value: unknown) {
  if (!value || typeof value !== 'object' || !('is_anonymous' in value) || value.is_anonymous !== true) return value
  const author = 'author' in value && value.author
  const alias = author && typeof author === 'object' && 'id' in author && author.id === 0
    && 'nickname' in author && typeof author.nickname === 'string' && author.nickname.trim()
  return { ...value, author: { id: 0, nickname: alias || '匿名用户' } }
}
const detail = z.preprocess(sanitize, post.extend({ content: z.string() }))
export const pageOf = <T>(row: z.ZodType<T>) => z.object({
  list: z.array(row).nullable().transform(rows => rows ?? []),
  total: z.number().int().nonnegative(), page: id, page_size: id, has_more: z.boolean(),
})
const feed = pageOf(z.preprocess(sanitize, post))
const ownFeed = pageOf(post)
const like = z.object({ is_liked: z.boolean(), like_count: z.number() })
const favorite = z.object({ is_favorited: z.boolean(), favorite_count: z.number() })
const count = z.number().int().nonnegative()
const commentFields = z.object({
  id, author: post.shape.author, content: z.string(), created_at: z.string(),
  is_anonymous: z.boolean(), is_author: flag, is_liked: flag, like_count: count,
  permissions: z.object({ can_delete: flag, can_report: flag }).nullish(),
  reply_to: z.object({ comment_id: id, nickname: z.string(), is_anonymous: z.boolean() }).nullish(),
})
const reply = z.preprocess(sanitize, commentFields)
const thread = z.preprocess(sanitize, commentFields.extend({
  reply_count: count.nullish(), has_more_replies: flag,
  replies: z.array(reply).nullish().transform(rows => rows ?? []),
}))
const created = z.object({ comment: reply, comment_count: count })
const deleted = z.object({ deleted_count: count, comment_count: count })
export type CommentRow = z.infer<typeof reply>
export type ThreadRow = z.infer<typeof thread>
export type CommentInput = {
  content: string; is_anonymous: boolean; parent_id?: number; reply_to_comment_id?: number
}
export type User = z.infer<typeof user>
export type Post = RawPost
export type Detail = z.infer<typeof detail>
export type Page = z.infer<typeof feed>
export type Picture = z.infer<typeof picture>
export type Credentials = { student_no: string; password: string }
export type PostInput = { board_id: number; title: string; content: string; images: Picture[]; is_anonymous: boolean }
export type Reason = { reason_code: string; reason_detail?: string }
export type Auth = Pick<RequestOptions, 'token' | 'signal'>

export function read<T>(schema: z.ZodType<T>) {
  return (value: unknown) => {
    const parsed = schema.safeParse(value)
    if (!parsed.success) throw new RequestFailure('invalidResponse')
    return parsed.data
  }
}
const empty = () => undefined

export const authenticate = (mode: 'login' | 'register', data: Credentials, signal: AbortSignal) =>
  request(`/auth/${mode}`, read(login), { method: 'POST', data, signal })
export const currentUser = (token: string, signal: AbortSignal) =>
  request('/users/me', read(user), { token, signal })
export const logout = (token: string) => request('/auth/logout', empty, { token, method: 'POST' })
export const createBoard = (name: string, auth: Auth) =>
  request('/boards', read(board), { ...auth, method: 'POST', data: { name } })
export const deleteBoard = (id: number, auth: Auth) =>
  request(`/boards/${id}`, empty, { ...auth, method: 'DELETE' })
export const listPosts = (params: Record<string, string | number>, auth: Auth) =>
  request('/posts', read(feed), { ...auth, params })
export const getPost = (id: number, auth: Auth) =>
  request(`/posts/${id}`, read(detail), auth)
export const savePost = (id: number | undefined, data: PostInput, auth: Auth) =>
  request(id ? `/posts/${id}` : '/posts', read(detail), { ...auth, method: id ? 'PUT' : 'POST', data })
export const removePost = (id: number, params: Reason | undefined, auth: Auth) =>
  request(`/posts/${id}`, empty, { ...auth, params, method: 'DELETE' })
export async function react(id: number, target: 'like' | 'favorite', enabled: boolean, auth: Auth) {
  const options: RequestOptions = { ...auth, method: enabled ? 'PUT' : 'DELETE' }
  return target === 'like'
    ? request(`/posts/${id}/like`, read(like), options)
    : request(`/posts/${id}/favorite`, read(favorite), options)
}
export function uploadImage(file: File, progress: (n: number) => void, auth: Auth) {
  const data = new FormData()
  data.append('file', file)
  return request('/files/images', read(picture), { ...auth, data, method: 'POST', progress })
}

export type ProfileChange = { nickname?: string; bio?: string; avatar_url?: string }
export const updateProfile = (data: ProfileChange, auth: Auth) =>
  request('/users/me', read(user), { ...auth, method: 'PATCH', data })

const myComment = z.object({
  id, content: z.string(), is_anonymous: z.boolean(), like_count: count, reply_count: count,
  created_at: z.string(), post: z.object({ id, title: z.string().nullish(), is_deleted: z.boolean() }),
})
export type MyComment = z.infer<typeof myComment>
export const personalComments = (page: number, auth: Auth) =>
  request('/users/me/comments', read(pageOf(myComment)), { ...auth, params: { page, page_size: 20 } })

export function personalPosts(tab: 'posts' | 'favorites', page: number, auth: Auth) {
  return request(`/users/me/${tab}`, read(tab === 'posts' ? ownFeed : feed), { ...auth, params: { page, page_size: 20 } })
}

export const lengthOf = (value: string) => Array.from(value).length
const pagination = (page: number) => ({ page, page_size: preview ? 4 : 20 })
export const listComments = (postId: number, page: number, auth: Auth) =>
  request(`/posts/${postId}/comments`, read(pageOf(thread)), { ...auth, params: pagination(page) })
export const listReplies = (parent: number, page: number, auth: Auth) =>
  request(`/comments/${parent}/replies`, read(pageOf(reply)), { ...auth, params: pagination(page) })
export const createComment = (postId: number, data: CommentInput, auth: Auth) =>
  request(`/posts/${postId}/comments`, read(created), { ...auth, method: 'POST', data })
export const likeComment = (commentId: number, enabled: boolean, auth: Auth) =>
  request(`/comments/${commentId}/like`, read(like), { ...auth, method: enabled ? 'PUT' : 'DELETE' })
export const deleteComment = (commentId: number, params: Reason | undefined, auth: Auth) =>
  request(`/comments/${commentId}`, read(deleted), { ...auth, method: 'DELETE', params })

export function dateLabel(raw: string) {
  const value = new Date(raw)
  return Number.isNaN(value.valueOf()) ? raw : value.toLocaleString('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  })
}
