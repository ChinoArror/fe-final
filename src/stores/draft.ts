import { shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import type { Picture } from '../api/forum'
import { useSession } from './session'

export const useDraft = defineStore('draft', () => {
  const session = useSession()
  const saved = shallowRef<{
    user: number
    post?: number
    title: string
    content: string
    board: number
    anonymous: boolean
    images: Array<File | Picture>
  }>()
  watch(() => session.version, () => {
    if (session.user?.id !== saved.value?.user) saved.value = undefined
  }, { flush: 'sync' })
  return { saved }
})
