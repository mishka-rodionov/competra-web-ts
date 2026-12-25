import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { competitionRepository } from '../api/competitionRepository'
import { useIsLoggedIn } from '../auth/useIsLoggedIn'
import { DebugErrorBanner } from '../components/DebugErrorBanner'
import { ErrorMessage } from '../components/ErrorMessage'
import { FullscreenImageViewer } from '../components/FullscreenImageViewer'
import { Loading } from '../components/Loading'
import { TabBar } from '../components/TabBar'
import { DistancesTab } from '../features/competition-detail/DistancesTab'
import { GroupsTab } from '../features/competition-detail/GroupsTab'
import {
  LIVE_STATUSES,
  STARTED_STATUSES,
  useCompetitionDetail,
  useParticipants,
  useTrackedDistances,
} from '../features/competition-detail/hooks'
import { InfoTab } from '../features/competition-detail/InfoTab'
import { LiveTracksTab } from '../features/competition-detail/LiveTracksTab'
import { ResultsTab } from '../features/competition-detail/ResultsTab'
import { StartProtocolTab } from '../features/competition-detail/StartProtocolTab'
import { useUserProfile } from '../features/profile/hooks'
import { analytics } from '../lib/analytics/analytics'
import { competitionYear } from '../lib/groupEligibility'
import { AnalyticsEvents, type RegistrationTeamSource } from '../lib/analytics/events'
import { ranksByScore } from '../lib/byChoiceMode'
import { competitionCourseFormat, resolveOvertimePolicies } from '../lib/courseFormat'
import type { RegisterEventRequest } from '../types/competition'

const TABS = [
  { key: 'info', label: 'О соревновании' },
  { key: 'groups', label: 'Группы' },
  { key: 'distances', label: 'Дистанции' },
  { key: 'start', label: 'Стартовый протокол' },
  { key: 'results', label: 'Результаты' },
]

/** Вкладка онлайн-треков участников — показывается не всегда (см. showLiveTracks). */
const LIVE_TRACKS_TAB = { key: 'tracks', label: 'Онлайн-треки' }

/**
 * Отдельный full-screen роут вне AppShell (без нижней навигации) — как и в старом приложении,
 * где Page.CompetitionDetail замещал MainScaffold целиком, а не открывался поверх таб-бара.
 */
export function CompetitionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  // Вкладка хранится в query-параметре (а не в useState), чтобы навигация со сплитов/графиков
  // участника или группы (navigate(-1)) возвращала на ту же вкладку, а не на дефолтную "info" —
  // при переходе на дочерний роут эта страница размонтируется, и обычный useState сбросился бы.
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const { data: detail, isLoading, isError, error } = useCompetitionDetail(id!)
  const { data: trackedDistances } = useTrackedDistances(id!)
  // Вкладка онлайн-треков — пока соревнование идёт или если треки уже есть (архив после финиша).
  // Трек можно включить за сутки до старта, но до старта треки видит только организатор — проверить,
  // что трекинг работает; остальным вкладка появляется со стартом.
  const hasTracks = (trackedDistances?.length ?? 0) > 0
  const showLiveTracks =
    detail != null &&
    (LIVE_STATUSES.has(detail.status) || (hasTracks && (STARTED_STATUSES.has(detail.status) || detail.viewerIsOrganizer === true)))
  const tabs = showLiveTracks ? [...TABS, LIVE_TRACKS_TAB] : TABS
  const tab = tabs.some((t) => t.key === tabParam) ? tabParam! : 'info'
  function setTab(key: string) {
    if (key === 'results' && id) analytics.trackEvent(AnalyticsEvents.resultsViewed(id))
    if (key === LIVE_TRACKS_TAB.key && id) analytics.trackEvent(AnalyticsEvents.eventLiveTracksOpened(id))
    setSearchParams(key === 'info' ? {} : { tab: key }, { replace: true })
  }
  const [registerError, setRegisterError] = useState<string | null>(null)
  const [showCoverViewer, setShowCoverViewer] = useState(false)

  // Группу, в которой зарегистрирован пользователь, ищем среди участников по userId — как в Android
  // (EventParticipantGroupViewModel). Так статус переживает обновление страницы.
  const queryClient = useQueryClient()
  const isLoggedIn = useIsLoggedIn()
  const { data: profile, isLoading: isProfileLoading } = useUserProfile()
  const { data: participants, isLoading: isParticipantsLoading } = useParticipants(id!)
  const registrationStatusLoading = isLoggedIn && (isProfileLoading || isParticipantsLoading)
  const registeredGroupId = (profile && participants?.find((p) => p.userId === profile.id)?.groupId) ?? null

  /** Список участников и счётчики мест в группах — после регистрации/отмены перечитываем с сервера. */
  async function refreshRegistration() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['participants', id] }),
      queryClient.invalidateQueries({ queryKey: ['competition-detail', id] }),
      queryClient.invalidateQueries({ queryKey: ['registered-competitions'] }),
    ])
  }

  async function handleRegister(request: RegisterEventRequest, teamSource: RegistrationTeamSource) {
    analytics.trackEvent(AnalyticsEvents.eventRegisterClicked(request.competitionId))
    const result = await competitionRepository.register(request)
    if (result.kind === 'success') {
      analytics.trackEvent(AnalyticsEvents.eventRegistered(request.competitionId, teamSource))
      setRegisterError(null)
      await refreshRegistration()
    } else {
      setRegisterError(result.message)
    }
  }

  async function handleCancelRegistration() {
    if (!detail) return
    const result = await competitionRepository.cancelRegistration(detail.id)
    if (result.kind === 'success') {
      setRegisterError(null)
      await refreshRegistration()
    } else {
      // Например, организатор уже завершил регистрацию — бэкенд отвечает 409 с текстом причины.
      setRegisterError(result.message)
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <header className="flex items-center gap-2 border-b border-outline-variant px-2 py-3">
        <button type="button" onClick={() => navigate(-1)} aria-label="Назад" className="px-2 text-xl">
          ←
        </button>
        <h1 className="truncate text-lg font-medium">{detail?.title ?? 'Соревнование'}</h1>
      </header>

      {isLoading ? (
        <Loading />
      ) : isError || !detail ? (
        <ErrorMessage message={isError ? (error as Error).message : 'Соревнование не найдено'} />
      ) : (
        <>
          {detail.imageUrl && (
            <button type="button" onClick={() => setShowCoverViewer(true)} className="block h-40 w-full shrink-0">
              <img src={detail.imageUrl} alt="" className="h-full w-full object-cover" />
            </button>
          )}
          <TabBar tabs={tabs} active={tab} onChange={setTab} />
          <div className="flex-1 overflow-y-auto">
            {tab === 'info' && <InfoTab detail={detail} />}
            {tab === 'groups' && (
              <GroupsTab
                competitionId={detail.id}
                groups={detail.participantGroups}
                competitionYear={competitionYear(detail.startDate, detail.timeZoneId)}
                profile={isLoggedIn ? (profile ?? null) : null}
                competitionFormat={competitionCourseFormat(detail.direction, detail.byChoiceMode)}
                overtimePolicies={resolveOvertimePolicies(
                  detail.overtimePolicy,
                  detail.timeOvertimePolicy,
                  detail.scoreOvertimePolicy,
                  ranksByScore(detail.direction, detail.byChoiceMode),
                )}
                isMixedFormat={detail.isMixedFormat ?? false}
                registrationOpen={detail.status === 'REGISTRATION_OPEN'}
                registeredGroupId={registeredGroupId}
                registrationStatusLoading={registrationStatusLoading}
                registerError={registerError}
                onRegister={handleRegister}
                onCancelRegistration={handleCancelRegistration}
              />
            )}
            {tab === 'distances' && (
              <DistancesTab competitionId={detail.id} direction={detail.direction} byChoiceMode={detail.byChoiceMode} />
            )}
            {tab === LIVE_TRACKS_TAB.key && <LiveTracksTab competitionId={detail.id} />}
            {tab === 'start' && (
              <StartProtocolTab competitionId={detail.id} groups={detail.participantGroups} timeZoneId={detail.timeZoneId} />
            )}
            {tab === 'results' && (
              <ResultsTab
                competitionId={detail.id}
                groups={detail.participantGroups}
                competitionStatus={detail.status}
                resultsStatus={detail.resultsStatus}
                direction={detail.direction}
                byChoiceMode={detail.byChoiceMode}
                hasTeamScoring={detail.teamScoring != null}
                hasRuns={detail.hasRuns ?? false}
              />
            )}
          </div>
        </>
      )}

      <DebugErrorBanner />

      {showCoverViewer && detail?.imageUrl && (
        <FullscreenImageViewer url={detail.imageUrl} onClose={() => setShowCoverViewer(false)} />
      )}
    </div>
  )
}
