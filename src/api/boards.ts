import type { Board } from '../domain/forum'
import { request, RequestFailure } from './client'

function isBoard(value: unknown): value is Board {
  return typeof value === 'object' && value !== null
    && 'id' in value && typeof value.id === 'number'
    && Number.isSafeInteger(value.id) && value.id > 0
    && 'name' in value && typeof value.name === 'string'
}

function readBoards(data: unknown): Board[] {
  if (data && typeof data === 'object' && 'list' in data
    && Array.isArray(data.list) && data.list.every(isBoard)) {
    return data.list.map(({ id, name }) => ({ id, name }))
  }
  throw new RequestFailure('invalidResponse')
}

// A09 is public. This request never needs the viewer's credentials.
export function listBoards(signal: AbortSignal) {
  return request('/boards', readBoards, { signal })
}
