export type Identity = 'guest' | 'user' | 'banned' | 'admin'
export type Access = 'public' | 'auth' | 'active' | 'admin'

export function allows(identity: Identity, access: Access) {
  if (access === 'public') return true
  if (identity === 'guest') return false
  if (access === 'admin') return identity === 'admin'
  return access === 'auth' || identity !== 'banned'
}

export interface Board {
  id: number
  name: string
}

export interface PublicPost {
  id: number
  title: string
  content: string
  board: Board
  author: string
  anonymous: boolean
  time: string
  pinned: boolean
  status: 'normal' | 'locked' | 'deleted'
  images: { url: string, alt: string }[]
  views: number
  comments: number
  likes: number
}

export function publicAuthor(anonymous: boolean, author: { id: number, nickname: string }) {
  if (anonymous && author.id !== 0) return '匿名用户'
  return author.nickname || (anonymous ? '匿名用户' : '用户')
}
