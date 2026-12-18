import axios from 'axios'

export type FailureKind =
  | 'configuration' | 'cancelled' | 'timeout' | 'network' | 'rateLimit'
  | 'server' | 'http' | 'business' | 'invalidResponse' | 'unexpected'

const descriptions: Record<FailureKind, string> = {
  configuration: '服务地址未配置或格式有误。',
  cancelled: '已取消请求。',
  timeout: '请求超时，请稍后重试。',
  network: '无法连接服务器，请检查网络。',
  rateLimit: '操作过于频繁，请稍后再试。',
  server: '服务暂时不可用，请稍后重试。',
  http: '请求未能完成。',
  business: '操作未能完成。',
  invalidResponse: '服务器返回的内容不完整，请稍后重试。',
  unexpected: '处理请求时发生错误，请重试。',
}

export class RequestFailure extends Error {
  constructor(
    readonly kind: FailureKind,
    readonly status?: number,
    readonly code?: number,
    readonly fields: ReadonlyMap<string, string> = new Map(),
    readonly retryAfter?: string,
    message?: string,
  ) {
    super(message || descriptions[kind])
    this.name = 'RequestFailure'
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function rejected(status: number, body: unknown, header: unknown) {
  const retryAfter = typeof header === 'string' ? header.trim() : undefined
  const envelope = record(body) ? body : {}
  const code = typeof envelope.code === 'number' ? envelope.code : undefined
  const fields = new Map<string, string>()
  const data = envelope.data
  if (record(data) && Array.isArray(data.errors)) {
    for (const error of data.errors) {
      if (record(error) && typeof error.field === 'string' && typeof error.message === 'string') {
        fields.set(error.field, error.message)
      }
    }
  }
  let kind: FailureKind = 'http'
  if (status === 429 || code === 42901) kind = 'rateLimit'
  else if (status >= 500 || code === 50000) kind = 'server'
  else if (code) kind = 'business'
  let message = kind === 'business' && typeof envelope.message === 'string'
    ? envelope.message : undefined
  if (kind === 'rateLimit' && retryAfter) {
    const seconds = /^\d+$/.test(retryAfter)
      ? Number(retryAfter) : Math.ceil((Date.parse(retryAfter) - Date.now()) / 1000)
    if (Number.isSafeInteger(seconds) && seconds > 0) {
      message = `操作过于频繁，请在 ${seconds} 秒后重试。`
    }
  }
  return new RequestFailure(kind, status, code, fields, retryAfter, message)
}

export function asFailure(error: unknown): RequestFailure {
  if (error instanceof RequestFailure) return error
  if (axios.isCancel(error) || (error instanceof Error && error.name === 'AbortError')) {
    return new RequestFailure('cancelled')
  }
  if (axios.isAxiosError(error)) {
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      return new RequestFailure('timeout')
    }
    const res = error.response
    if (res) return rejected(res.status, res.data, res.headers['retry-after'])
    if (error.code === 'ERR_NETWORK' || error.request) return new RequestFailure('network')
  }
  return new RequestFailure('unexpected')
}

function apiBase(raw?: string) {
  const base = raw?.trim()
  if (!base || /[\\?#\s]/.test(base)) return
  if (/^\/(?!\/)/.test(base)) return base
  if (!/^https?:\/\/[^/]/i.test(base)) return
  try {
    const url = new URL(base)
    if (url.hostname && !url.username && !url.password) return base
  } catch {
    return
  }
}

const baseURL = apiBase(import.meta.env.VITE_API_BASE_URL)
export const apiConfigured = Boolean(baseURL)
const client = axios.create({ baseURL, timeout: 12_000, allowAbsoluteUrls: false })

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  params?: Record<string, string | number | boolean>
  data?: unknown
  signal?: AbortSignal
  token?: string
  progress?: (percent: number) => void
}

// Only API modules supply paths. Authorization is explicit and never stored in defaults.
export async function request<T>(
  path: `/${string}`,
  decode: (data: unknown) => T,
  { token, progress, ...options }: RequestOptions = {},
): Promise<T> {
  if (import.meta.env.DEV && !import.meta.env.VITE_API_BASE_URL?.trim()
    && import.meta.env.VITE_USE_FIXTURES !== 'false') {
    const { simulate } = await import('../fixtures/simulate')
    const data = await simulate(path, { ...options, token, progress })
    options.signal?.throwIfAborted()
    return decode(data)
  }
  if (!apiConfigured || path.startsWith('//')) {
    throw new RequestFailure('configuration')
  }
  const response = await client.request<unknown>({
    ...options,
    url: path,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    onUploadProgress: progress ? event => {
      if (event.total) progress(Math.round(event.loaded * 100 / event.total))
    } : undefined,
  }).catch((error: unknown) => { throw asFailure(error) })

  const body = response.data
  if (!record(body) || !Number.isInteger(body.code) || typeof body.message !== 'string') {
    throw new RequestFailure('invalidResponse', response.status)
  }
  if (body.code !== 0) throw rejected(response.status, body, response.headers['retry-after'])
  return decode(body.data)
}
