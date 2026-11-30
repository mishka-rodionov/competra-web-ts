import { authRequest } from './client'
import { safeApiCall } from './safeApiCall'
import type { RaceResult } from '../types/raceResult'

/** Результаты пользователя на соревнованиях Competra (eSport `/diary/race-results`, только опубликованные). */
export const raceResultRepository = {
  getAll(from?: string, to?: string) {
    const params = new URLSearchParams()
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    const query = params.toString()
    return safeApiCall(() => authRequest<RaceResult[]>(`/diary/race-results${query ? `?${query}` : ''}`))
  },
}
