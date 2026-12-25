import { authRequest, publicRequest } from './client'
import { safeApiCall } from './safeApiCall'
import type { CompetitionRuns, SaveCompetitionRunsRequest } from '../types/runs'

/** Заходы соревнования и сетка «группа × заход → дистанция» (лабиринт). */
export const runRepository = {
  /** Заходы по порядку и сетка; пустые списки — соревнование без заходов. */
  getRuns(competitionId: string) {
    return safeApiCall(() =>
      publicRequest<CompetitionRuns>(`/event/orienteering/runs?${new URLSearchParams({ competitionId })}`),
    )
  },

  /** Сохраняет заходы и сетку целиком: отсутствующие в запросе заходы сервер помечает удалёнными. */
  saveRuns(request: SaveCompetitionRunsRequest) {
    return safeApiCall(() =>
      authRequest<CompetitionRuns>('/event/orienteering/save/runs', {
        method: 'POST',
        body: JSON.stringify(request),
      }),
    )
  },
}
