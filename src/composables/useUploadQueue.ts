import { computed, onScopeDispose, reactive, ref } from 'vue'
import { uploadImage, type Picture } from '../api/forum'
import { asFailure } from '../api/client'
import { useSession } from '../stores/session'

type Item = {
  key: number
  src: string
  picture?: Picture
  broken?: boolean
  attempt?: number
  file?: File
  progress: number
  error?: string
  controller?: AbortController
}

const formats: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
}
export function validImage(file: File) {
  const type = formats[/\.(\w+)$/.exec(file.name)?.[1]?.toLowerCase() ?? '']
  return !!type && type === file.type && file.size > 0 && file.size <= 5 * 1024 * 1024
}
export function useUploadQueue() {
  const session = useSession()
  const items = reactive<Item[]>([])
  const blocked = computed(() => items.some(i => !i.picture || i.broken))
  const warning = ref('')
  let serial = 0
  let stopped = false
  let running = 0
  function pump() {
    if (stopped || session.guest || session.identity === 'banned') return
    for (const item of items) {
      if (running >= 3) break
      if (item.file && !item.controller && !item.picture && !item.error) void send(item, item.file)
    }
  }
  async function send(item: Item, file: File) {
    const controller = new AbortController()
    item.controller = controller
    running++
    try {
      const picture = await session.call(auth => uploadImage(file, n => {
        if (!controller.signal.aborted) item.progress = n
      }, auth), controller.signal)
      if (!controller.signal.aborted) item.picture = picture
    } catch (err) {
      if (!controller.signal.aborted) item.error = asFailure(err).message
    } finally {
      running--
      item.controller = undefined
      pump()
    }
  }
  function add(files: Array<File | Picture>) {
    const invalid: string[] = []
    for (const file of files) {
      if (!(file instanceof File)) {
        items.push({ key: ++serial, src: file.url, picture: file, progress: 100 })
        continue
      }
      if (!validImage(file)) {
        invalid.push(file.name)
        continue
      }
      items.push({ key: ++serial, src: URL.createObjectURL(file), file, progress: 0 })
    }
    warning.value = invalid.length ? invalid.join('、') + ' 未添加，请检查格式和文件大小。' : ''
    pump()
  }
  function retry(index: number) {
    const item = items[index]!
    if (item.broken) {
      item.attempt = (item.attempt ?? 0) + 1
      return
    }
    item.error = undefined
    item.progress = 0
    pump()
  }
  function move(index: number, step: number) {
    const next = index + step
    if (next < 0 || next >= items.length) return
    items.splice(next, 0, items.splice(index, 1)[0]!)
  }
  function remove(index: number) {
    const item = items.splice(index, 1)[0]!
    item.controller?.abort()
    if (item.file) URL.revokeObjectURL(item.src)
  }
  onScopeDispose(() => {
    stopped = true
    while (items.length) remove(items.length - 1)
  })
  return { items, warning, blocked, add, retry, move, remove }
}
