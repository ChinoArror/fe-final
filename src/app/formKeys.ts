// Follow form order without stealing Enter from buttons, menus or IME candidates.
export function formKeys(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
    event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return
  const field = event.target
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return
  const form = field.form
  if (!form || field.readOnly || field.matches('[type=file], [type=range]')) return
  event.preventDefault()
  if (event.repeat) return
  const fields = Array.from(form.elements)
  const next = fields.slice(fields.indexOf(field) + 1).find((el): el is HTMLElement =>
    (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) &&
    !el.readOnly && !el.matches(':disabled, [type=checkbox], [type=radio], [type=file], [type=range], [type=hidden]') &&
    el.getClientRects().length > 0)
  if (next) return next.focus()
  const submit = fields.find((el): el is HTMLButtonElement => el instanceof HTMLButtonElement && el.type === 'submit')
  if (!submit?.matches(':disabled')) form.requestSubmit(submit)
}
