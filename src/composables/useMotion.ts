import { onScopeDispose, ref } from 'vue'

export function useMotion() {
  const query = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const enabled = ref(!!query && !query.matches)
  const update = () => { enabled.value = !query.matches }
  query?.addEventListener('change', update)
  onScopeDispose(() => query?.removeEventListener('change', update))
  return enabled
}

// Keep links and buttons native and add arrow navigation to the tab strips.
export function moveTab(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const bar = event.currentTarget as HTMLElement
  const items = Array.from(bar.querySelectorAll<HTMLElement>(':scope > a, :scope > button:not(:disabled)'))
  const at = items.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown'
  const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
  if (!forward && !backward && event.key !== 'Home' && event.key !== 'End') return
  event.preventDefault()
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
    (at + (forward ? 1 : -1) + items.length) % items.length
  items[next]?.focus()
  if (next !== at) items[next]?.click()
}
