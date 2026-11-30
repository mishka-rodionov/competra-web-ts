import { authRequest } from './client'
import { safeApiCall, safeApiCallUnit } from './safeApiCall'
import type { Season, SeasonRequest, TrainingBlock, TrainingBlockRequest } from '../types/season'

/** Сезоны и блоки плана (eSport `/diary/seasons`, `/diary/training-blocks`; без 409, удаление мягкое). */
export const seasonRepository = {
  getSeasons() {
    return safeApiCall(() => authRequest<Season[]>('/diary/seasons'))
  },
  saveSeason(request: SeasonRequest) {
    return safeApiCall(() => authRequest<Season[]>('/diary/seasons', { method: 'POST', body: JSON.stringify([request]) }))
  },
  deleteSeason(id: number) {
    return safeApiCallUnit(() => authRequest(`/diary/seasons/${id}`, { method: 'DELETE' }))
  },
  getBlocks() {
    return safeApiCall(() => authRequest<TrainingBlock[]>('/diary/training-blocks'))
  },
  saveBlock(request: TrainingBlockRequest) {
    return safeApiCall(() =>
      authRequest<TrainingBlock[]>('/diary/training-blocks', { method: 'POST', body: JSON.stringify([request]) }),
    )
  },
  deleteBlock(id: number) {
    return safeApiCallUnit(() => authRequest(`/diary/training-blocks/${id}`, { method: 'DELETE' }))
  },
}
