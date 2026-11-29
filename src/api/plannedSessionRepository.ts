import { authRequest } from './client'
import { safeApiCall, safeApiCallUnit } from './safeApiCall'
import type { PlannedSession, PlannedSessionRequest } from '../types/plannedSession'

/** Плановые тренировки дневника (eSport `/diary/planned-sessions`, без 409, удаление мягкое). */
export const plannedSessionRepository = {
  /** Все плановые пользователя, включая удалённые (`isDeleted`). */
  getAll() {
    return safeApiCall(() => authRequest<PlannedSession[]>('/diary/planned-sessions'))
  },

  /** Upsert одной плановой; ответ — список из одной сохранённой. */
  save(request: PlannedSessionRequest) {
    return safeApiCall(() =>
      authRequest<PlannedSession[]>('/diary/planned-sessions', {
        method: 'POST',
        body: JSON.stringify([request]),
      }),
    )
  },

  /** Мягкое удаление; ссылки тренировок на плановую сервер обнуляет. */
  delete(id: number) {
    return safeApiCallUnit(() => authRequest(`/diary/planned-sessions/${id}`, { method: 'DELETE' }))
  },
}
