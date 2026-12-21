import { shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { z } from 'zod'
import { picture, type Picture } from '../api/forum'
import { preview } from '../app/catalog'
import { useSession } from './session'

const env = preview ? 'sandbox' : import.meta.env.VITE_API_BASE_URL?.trim() || 'default'
const storageKey = (user: number, post?: number) => `tenzor-draft:${env}:${user}:${post ?? 'new'}`

const localDraftSchema = z.object({
  user: z.number().int().positive(),
  post: z.number().int().positive().optional(),
  title: z.string(),
  content: z.string(),
  board: z.number().int().nonnegative(),
  anonymous: z.boolean(),
  images: z.array(picture),
})

export type DraftData = {
  user: number
  post?: number
  title: string
  content: string
  board: number
  anonymous: boolean
  images: Array<File | Picture>
}
export type LocalDraft = z.infer<typeof localDraftSchema>

export const useDraft = defineStore('draft', () => {
  const session = useSession()
  const saved = shallowRef<DraftData>()
  watch(() => session.version, () => {
    if (session.user?.id !== saved.value?.user) saved.value = undefined
  }, { flush: 'sync' })

  function saveLocal(data: LocalDraft) {
    try {
      localStorage.setItem(storageKey(data.user, data.post), JSON.stringify(data))
      return true
    } catch {
      return false
    }
  }
  function loadLocal(user: number, post?: number): LocalDraft | undefined {
    const key = storageKey(user, post)
    try {
      const raw = localStorage.getItem(key)
      if (!raw) return
      const parsed = localDraftSchema.safeParse(JSON.parse(raw))
      if (!parsed.success || parsed.data.user !== user || parsed.data.post !== post) {
        localStorage.removeItem(key)
        return
      }
      return parsed.data
    } catch {
      return
    }
  }
  function clearLocal(user: number, post?: number) {
    try {
      localStorage.removeItem(storageKey(user, post))
    } catch { /* Storage may be unavailable. */ }
  }

  return { saved, saveLocal, loadLocal, clearLocal }
})
