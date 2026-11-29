import { useQuery } from '@tanstack/react-query'
import { competitionRepository } from '../../api/competitionRepository'
import { diaryRepository } from '../../api/diaryRepository'
import { useIsLoggedIn } from '../../auth/useIsLoggedIn'

export function useWorkouts() {
  const isLoggedIn = useIsLoggedIn()
  return useQuery({
    queryKey: ['workouts'],
    queryFn: async () => {
      const result = await diaryRepository.getWorkouts()
      if (result.kind === 'error') throw new Error(result.message)
      return [...result.data].sort((a, b) => (b.startedAt ?? b.scheduledDate ?? 0) - (a.startedAt ?? a.scheduledDate ?? 0))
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
