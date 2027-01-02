import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { clubRepository } from '../../api/clubRepository'
import { competitionRepository } from '../../api/competitionRepository'
import { distanceRepository } from '../../api/distanceRepository'
import { liveTrackRepository } from '../../api/liveTrackRepository'
import { resultRepository } from '../../api/resultRepository'
import { runRepository } from '../../api/runRepository'

export function useCompetitionDetail(competitionId: string) {
  return useQuery({
    queryKey: ['competition-detail', competitionId],
    queryFn: async () => {
      const result = await competitionRepository.getCompetitionDetail(competitionId)
      if (result.kind === 'error') throw new Error(result.message)
      return result.data
    },
  })
}

export function useOrganizerClubName(clubId: string | null | undefined) {
  return useQuery({
    queryKey: ['club-name', clubId],
    queryFn: async () => {
      const result = await clubRepository.getClub(clubId!)
      return result.kind === 'success' ? result.data.name : null
    },
    enabled: clubId != null,
  })
}

export function useDistances(competitionId: string) {
  return useQuery({
    queryKey: ['distances', competitionId],
    queryFn: async () => {
      const result = await distanceRepository.getByCompetition(competitionId)
      if (result.kind === 'error') throw new Error(result.message)
      return result.data
    },
  })
}

/** Период обновления списка дистанций с онлайн-треками (счётчики «на дистанции»). */
const TRACKED_DISTANCES_POLL_MS = 15_000

/**
 * Дистанции с онлайн-треками. Ошибка не бросается: процесс трекинга на бэкенде отдельный, и его
 * недоступность не должна ломать страницу соревнования — вкладка просто не появится.
 */
export function useTrackedDistances(competitionId: string, poll = false) {
  return useQuery({
    queryKey: ['tracked-distances', competitionId],
    queryFn: async () => {
      const result = await liveTrackRepository.getDistances(competitionId)
      return result.kind === 'success' ? result.data : []
    },
    refetchInterval: poll ? TRACKED_DISTANCES_POLL_MS : false,
  })
}

export function useParticipants(competitionId: string) {
  return useQuery({
    queryKey: ['participants', competitionId],
    queryFn: async () => {
      const result = await resultRepository.getParticipants(competitionId)
      if (result.kind === 'error') throw new Error(result.message)
      return result.data
    },
  })
}

/** Статусы соревнования «идёт сейчас». */
export const LIVE_STATUSES = new Set(['IN_PROGRESS', 'STARTED'])
/** Статусы «соревнование уже стартовало» — идёт или завершено. */
export const STARTED_STATUSES = new Set([...LIVE_STATUSES, 'FINISHED', 'ARCHIVED'])
const LIVE_POLL_INTERVAL_MS = 30_000

export function useResults(competitionId: string, competitionStatus: string) {
  return useQuery({
    queryKey: ['results', competitionId],
    queryFn: async () => {
      const result = await resultRepository.getResults(competitionId)
      if (result.kind === 'error') throw new Error(result.message)
      return result.data
    },
    refetchInterval: LIVE_STATUSES.has(competitionStatus) ? LIVE_POLL_INTERVAL_MS : false,
  })
}

/** Командный зачёт; enabled — зачёт включён в соревновании. Обновляется вместе с результатами во время старта. */
export function useTeamStandings(competitionId: string, competitionStatus: string, enabled: boolean) {
  return useQuery({
    queryKey: ['team-standings', competitionId],
    queryFn: async () => {
      const result = await resultRepository.getTeamStandings(competitionId)
      if (result.kind === 'error') throw new Error(result.message)
      return result.data
    },
    enabled,
    refetchInterval: LIVE_STATUSES.has(competitionStatus) ? LIVE_POLL_INTERVAL_MS : false,
  })
}

/**
 * Подсказки для поля «Команда» в диалоге регистрации. Ошибка не бросается наружу: без подсказок
 * поле остаётся обычным текстовым.
 */
export function useRegistrationTeamOptions(competitionId: string) {
  return useQuery({
    queryKey: ['registration-team-options', competitionId],
    queryFn: async () => {
      const result = await competitionRepository.getRegistrationTeamOptions(competitionId)
      if (result.kind === 'error') throw new Error(result.message)
      return result.data
    },
    staleTime: 0,
    retry: false,
  })
}

/** Клубы с названием, совпавшим с подписью команды; null — не искать. */
export function useClubMatches(name: string | null) {
  return useQuery({
    queryKey: ['club-match', name],
    queryFn: async () => {
      const result = await clubRepository.matchClubs(name!)
      if (result.kind === 'error') throw new Error(result.message)
      return result.data
    },
    enabled: name != null,
    retry: false,
  })
}

/** Заходы соревнования и сетка «группа × заход → дистанция» (лабиринт); пустые списки — без заходов. */
/**
 * Заход, открытый на странице сплитов или графика (`?run=…`, лабиринт): у участника результат в каждом
 * заходе, а у группы — своя дистанция. Без параметра — соревнование без заходов.
 */
export function useSelectedRun(competitionId: string) {
  const [searchParams] = useSearchParams()
  const runId = searchParams.get('run')
  const { data: runs, isLoading } = useRuns(competitionId, runId != null)
  return { runId, runs, run: runs?.runs.find((r) => r.id === runId), isLoading }
}

export function useRuns(competitionId: string, enabled = true) {
  return useQuery({
    queryKey: ['runs', competitionId],
    queryFn: async () => {
      const result = await runRepository.getRuns(competitionId)
      if (result.kind === 'error') throw new Error(result.message)
      return result.data
    },
    enabled,
  })
}
