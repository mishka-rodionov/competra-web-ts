import { useQuery, useQueryClient } from '@tanstack/react-query'
import { plannedSessionRepository } from '../../api/plannedSessionRepository'
import type { Workout, WorkoutRequest } from '../../types/workout'
import { competitionRepository } from '../../api/competitionRepository'
import { diaryRepository } from '../../api/diaryRepository'
import { useIsLoggedIn } from '../../auth/useIsLoggedIn'
import { raceResultRepository } from '../../api/raceResultRepository'
import { seasonRepository } from '../../api/seasonRepository'
import { planTemplateRepository } from '../../api/planTemplateRepository'
import type { PlannedSessionRequest } from '../../types/plannedSession'

export function useWorkouts() {
  const isLoggedIn = useIsLoggedIn()
  return useQuery({
    queryKey: ['workouts'],
    queryFn: async () => {
      const result = await diaryRepository.getWorkouts()
      if (result.kind === 'error') throw new Error(result.message)
      return [...result.data].sort(
        (a, b) => (b.startedAt ?? b.scheduledDate ?? 0) - (a.startedAt ?? a.scheduledDate ?? 0),
      )
    },
    enabled: isLoggedIn,
  })
}

/** Бэкенд не отдаёт тренировку по id отдельно — как и в старом приложении, находим её в общем списке. */
export function useWorkout(id: number) {
  const query = useWorkouts()
  return { ...query, data: query.data?.find((w) => w.id === id) }
}

/** Тренировочная дистанция азимутной тренировки по серверному id. */
export function useTrainingCourse(id: number | null | undefined) {
  const isLoggedIn = useIsLoggedIn()
  return useQuery({
    queryKey: ['trainingCourse', id],
    queryFn: async () => {
      const result = await diaryRepository.getTrainingCourse(id as number)
      if (result.kind === 'error') throw new Error(result.message)
      return result.data
    },
    enabled: isLoggedIn && id != null,
  })
}

/**
 * Соревнования, на которые зарегистрирован пользователь (`GET /event/orienteering/competitions/registered`) —
 * флажки стартов в календаре. Тот же ключ кэша, что у «Моих стартов» в профиле.
 */
export function useRegisteredStarts() {
  const isLoggedIn = useIsLoggedIn()
  return useQuery({
    queryKey: ['registered-competitions'],
    queryFn: async () => {
      const result = await competitionRepository.getRegisteredCompetitions()
      if (result.kind === 'error') throw new Error(result.message)
      return result.data
    },
    enabled: isLoggedIn,
  })
}

/** Плановые тренировки (без удалённых), по дню и порядку в дне. */
export function usePlannedSessions() {
  const isLoggedIn = useIsLoggedIn()
  return useQuery({
    queryKey: ['planned-sessions'],
    queryFn: async () => {
      const result = await plannedSessionRepository.getAll()
      if (result.kind === 'error') throw new Error(result.message)
      return result.data
        .filter((s) => !s.isDeleted)
        .sort(
          (a, b) => a.plannedDate.localeCompare(b.plannedDate) || a.sortOrder - b.sortOrder || a.id - b.id,
        )
    },
    enabled: isLoggedIn,
  })
}

/**
 * Запрос на сохранение существующей тренировки с правками [patch] — для привязки к плану и RPE со страницы
 * тренировки. Поля азимута не передаются (`trainingKind` нет — сервер их не трогает), всё остальное — как было.
 */
export function workoutToRequest(w: Workout, patch: Partial<WorkoutRequest> = {}): WorkoutRequest {
  return {
    workoutId: w.id,
    sportType: w.sportType,
    status: w.status,
    scheduledDate: w.scheduledDate,
    startedAt: w.startedAt,
    durationSeconds: w.durationSeconds,
    distanceMeters: w.distanceMeters,
    elevationGainMeters: w.elevationGainMeters,
    notes: w.notes,
    trackEncoded: w.trackEncoded,
    heartRateEncoded: w.heartRateEncoded ?? null,
    avgHeartRate: w.avgHeartRate ?? null,
    maxHeartRate: w.maxHeartRate ?? null,
    plannedSessionId: w.plannedSessionId ?? null,
    workoutType: w.workoutType ?? null,
    rpe: w.rpe ?? null,
    // Ручные зоны (этап 4е) сервер заменяет при каждом сохранении — шлём сохранённые.
    manualZoneSeconds: w.manualZoneSeconds ?? null,
    // Источник не меняем: COMPETITION сервер держит сам, остальное — как было.
    source: null,
    runDetails: w.runDetails,
    bikeDetails: w.bikeDetails,
    skiDetails: w.skiDetails,
    ...patch,
  }
}

/** Сохраняет правку тренировки и обновляет кэш тренировок. `true` — успешно. */
export function useSaveWorkoutPatch() {
  const queryClient = useQueryClient()
  return async (w: Workout, patch: Partial<WorkoutRequest>): Promise<boolean> => {
    const result = await diaryRepository.saveWorkout(workoutToRequest(w, patch))
    if (result.kind === 'error') return false
    await queryClient.invalidateQueries({ queryKey: ['workouts'] })
    return true
  }
}

/** Свои тренировочные дистанции азимута (без удалённых) — выбор в плановой тренировке азимута. */
export function useTrainingCourses() {
  const isLoggedIn = useIsLoggedIn()
  return useQuery({
    queryKey: ['training-courses'],
    queryFn: async () => {
      const result = await diaryRepository.getTrainingCourses()
      if (result.kind === 'error') throw new Error(result.message)
      return result.data.filter((c) => !c.isDeleted)
    },
    enabled: isLoggedIn,
  })
}

/** Результаты стартов Competra по id соревнования — строка результата на карточке плановой «Старт» (этап 3в). */
export function useRaceResults() {
  const isLoggedIn = useIsLoggedIn()
  return useQuery({
    queryKey: ['race-results'],
    queryFn: async () => {
      const result = await raceResultRepository.getAll()
      if (result.kind === 'error') throw new Error(result.message)
      return new Map(result.data.map((r) => [r.competitionId, r]))
    },
    enabled: isLoggedIn,
  })
}

/** Сезоны (без удалённых), новые сверху (этап 3а). */
export function useSeasons() {
  const isLoggedIn = useIsLoggedIn()
  return useQuery({
    queryKey: ['seasons'],
    queryFn: async () => {
      const result = await seasonRepository.getSeasons()
      if (result.kind === 'error') throw new Error(result.message)
      return result.data.filter((s) => !s.isDeleted).sort((a, b) => b.startDate.localeCompare(a.startDate))
    },
    enabled: isLoggedIn,
  })
}

/** Блоки плана (без удалённых), по дате начала. */
export function useTrainingBlocks() {
  const isLoggedIn = useIsLoggedIn()
  return useQuery({
    queryKey: ['training-blocks'],
    queryFn: async () => {
      const result = await seasonRepository.getBlocks()
      if (result.kind === 'error') throw new Error(result.message)
      return result.data.filter((b) => !b.isDeleted).sort((a, b) => a.startDate.localeCompare(b.startDate))
    },
    enabled: isLoggedIn,
  })
}

/** Шаблоны недели (без удалённых), этап 3д. */
export function usePlanTemplates() {
  const isLoggedIn = useIsLoggedIn()
  return useQuery({
    queryKey: ['plan-templates'],
    queryFn: async () => {
      const result = await planTemplateRepository.getAll()
      if (result.kind === 'error') throw new Error(result.message)
      return result.data.filter((t) => !t.isDeleted).sort((a, b) => a.title.localeCompare(b.title))
    },
    enabled: isLoggedIn,
  })
}

/**
 * Копирование недели / заполнение из шаблона: сохраняет новые плановые (одним запросом) и мягко удаляет
 * заменяемые. Возвращает число созданных.
 */
export function useApplyPlanChange() {
  const queryClient = useQueryClient()
  return async (toCreate: PlannedSessionRequest[], toDelete: { id: number }[]): Promise<number> => {
    for (const s of toDelete) await plannedSessionRepository.delete(s.id)
    const result = toCreate.length ? await plannedSessionRepository.saveAll(toCreate) : null
    await queryClient.invalidateQueries({ queryKey: ['planned-sessions'] })
    return result?.kind === 'success' ? result.data.length : 0
  }
}

/** «Часы и сервисы» (`/diary/devices`): подключения и согласие. */
export function useDeviceConnections() {
  const isLoggedIn = useIsLoggedIn()
  return useQuery({
    queryKey: ['deviceConnections'],
    queryFn: async () => {
      const result = await diaryRepository.getConnections()
      if (result.kind === 'error') throw new Error(result.message)
      return result.data
    },
    enabled: isLoggedIn,
  })
}
