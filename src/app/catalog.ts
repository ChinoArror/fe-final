import type { Board, Identity, PublicPost } from '../domain/forum'

export interface Catalog {
  boards: Board[]
  posts: PublicPost[]
  ownPostIds: number[]
  names: Partial<Record<Identity, string>>
}

export const catalog: Catalog = { boards: [], posts: [], ownPostIds: [], names: {} }
export const preview = import.meta.env.DEV && !import.meta.env.VITE_API_BASE_URL?.trim()
  && import.meta.env.VITE_USE_FIXTURES !== 'false'
