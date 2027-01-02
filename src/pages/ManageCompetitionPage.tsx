import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { BackButton } from '../components/BackButton'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import { TabBar } from '../components/TabBar'
import { DistancesTab } from '../features/competition-detail/DistancesTab'
import { useDistances } from '../features/competition-detail/hooks'
import { EditCompetitionTab } from '../features/management/EditCompetitionTab'
import { LinkRequestsTab } from '../features/management/LinkRequestsTab'
import { useGroups, useManagedCompetition, useRuns } from '../features/management/hooks'
import { RunsTab } from '../features/management/RunsTab'
import { DISCIPLINE_LABYRINTH } from '../types/runs'
import { ManageGroupsTab } from '../features/management/ManageGroupsTab'
import { ManageResultsTab } from '../features/management/ManageResultsTab'
import { GroupsWithoutControlTimeBanner, GroupsWithoutDistanceBanner } from '../features/management/NoDistanceNotice'
import { ParticipantsManageTab } from '../features/management/ParticipantsManageTab'
import { usePendingLinkCounts } from '../features/participant-links/hooks'
import {
  competitionCourseFormat,
  effectiveFormat,
  formatRanksByScore,
  groupsWithoutRequiredControlTime,
  overtimePoliciesRequest,
} from '../lib/courseFormat'
import { groupsWithoutDistance } from '../lib/groupDistance'
import type { TabLeave } from '../lib/useTabLeaveGuard'

const TABS = [
  { key: 'edit', label: 'Общее' },
  { key: 'groups', label: 'Группы' },
  { key: 'participants', label: 'Участники' },
  { key: 'distances', label: 'Дистанции' },
  { key: 'runs', label: 'Заходы' },
  { key: 'results', label: 'Результаты' },
  { key: 'links', label: 'Заявки' },
]

/** Организаторский экран — редактирование уже созданного соревнования (в отличие от /competition/:id, публичного просмотра). */
export function ManageCompetitionPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  // ?tab=runs — после создания лабиринта мастер открывает сразу вкладку «Заходы».
  const [searchParams] = useSearchParams()
  const [tab, setTab] = useState(() => searchParams.get('tab') ?? 'edit')
  // Вкладка, на которую уходят с несохранёнными «Общим» или «Заходами»: откроется после ответа в диалоге.
  const [pendingTab, setPendingTab] = useState<string | null>(null)
  const [hasTabChanges, setHasTabChanges] = useState(false)
  const { data: competition, isLoading, isError, error } = useManagedCompetition(id!)
  const { data: pendingCounts } = usePendingLinkCounts()
  const pendingLinks = pendingCounts?.[id!] ?? 0
  const { data: runs } = useRuns(id!)
  const hasRuns = (runs?.runs.length ?? 0) > 0
  // Вкладка «Заходы» — у лабиринта и у соревнования, где заходы уже есть.
  const showRuns = competition?.discipline === DISCIPLINE_LABYRINTH || hasRuns
  const tabs = TABS.filter((t) => t.key !== 'runs' || showRuns).map((t) =>
    t.key === 'links' && pendingLinks > 0 ? { ...t, label: `Заявки (${pendingLinks})` } : t,
  )
  const { data: groups } = useGroups(id!)
  const { data: distances } = useDistances(id!)
  // У прошедшего соревнования (импорт протоколов) группы без дистанций — норма, напоминать не о чем.
  const isFinished = competition?.competition.status === 'FINISHED' || competition?.competition.status === 'ARCHIVED'
  // С заходами дистанция группы — в сетке: без дистанции группа, у которой нет ни одной клетки.
  const noDistanceTitles =
    groups && distances && !isFinished
      ? hasRuns
        ? groups
            .filter((g) => !runs!.groupDistances.some((c) => c.groupId === g.groupId && distances.some((d) => d.id === c.distanceId)))
            .map((g) => g.title)
        : showRuns
          ? []
          : groupsWithoutDistance(groups, distances).map((g) => g.title)
      : []
  // Группы на дистанции с баллами со штрафом без КВ (своего и соревнования) — штраф не начислится.
  const competitionFormat = competitionCourseFormat(competition?.direction, competition?.byChoiceMode)
  const noControlTimeTitles =
    competition && groups && distances && !isFinished
      ? groupsWithoutRequiredControlTime(
          groups,
          (g) => formatRanksByScore(effectiveFormat(distances.find((d) => d.id === g.distanceId), competitionFormat)),
          overtimePoliciesRequest(competition).scoreOvertimePolicy,
          competition.controlTimeMinutes,
        ).map((g) => g.title)
      : []

  function openTab(key: string) {
    if (key !== tab && hasTabChanges) setPendingTab(key)
    else setTab(key)
  }

  const tabLeave: TabLeave = {
    onChangesChange: setHasTabChanges,
    isRequested: pendingTab != null,
    onLeave() {
      if (pendingTab != null) setTab(pendingTab)
      setPendingTab(null)
    },
    onStay: () => setPendingTab(null),
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <header className="flex items-center gap-1 border-b border-outline-variant px-1 py-1">
        <BackButton onClick={() => navigate('/management')} />
        <h1 className="truncate text-lg font-medium">{competition?.competition.title ?? 'Соревнование'}</h1>
      </header>

      {isLoading ? (
        <Loading />
      ) : isError || !competition ? (
        <ErrorMessage message={isError ? (error as Error).message : 'Соревнование не найдено'} />
      ) : (
        <>
          <TabBar tabs={tabs} active={tab} onChange={openTab} />
          {noControlTimeTitles.length > 0 && (
            <div className="px-4 pt-4">
              <GroupsWithoutControlTimeBanner
                titles={noControlTimeTitles}
                hint="Задайте КВ у групп или на вкладке «Общее» у соревнования."
                onOpenGroups={tab === 'groups' ? undefined : () => openTab('groups')}
              />
            </div>
          )}
          {noDistanceTitles.length > 0 && (
            <div className="px-4 pt-4">
              <GroupsWithoutDistanceBanner
                titles={noDistanceTitles}
                onOpenGroups={tab === (showRuns ? 'runs' : 'groups') ? undefined : () => openTab(showRuns ? 'runs' : 'groups')}
              />
            </div>
          )}
          <div className="flex-1 overflow-y-auto">
            {tab === 'edit' && <EditCompetitionTab competition={competition} tabLeave={tabLeave} />}
            {tab === 'groups' && (
              <ManageGroupsTab
                competitionId={competition.competitionId}
                competitionFormat={competitionCourseFormat(competition.direction, competition.byChoiceMode)}
                scoreOvertimePolicy={overtimePoliciesRequest(competition).scoreOvertimePolicy}
                competitionControlTimeMinutes={competition.controlTimeMinutes}
                competitionTeamCounted={competition.teamScoring?.groupCountedResults ?? null}
              />
            )}
            {tab === 'participants' && <ParticipantsManageTab competition={competition} />}
            {tab === 'distances' && (
              <DistancesTab
                competitionId={competition.competitionId}
                showImport
                direction={competition.direction}
                byChoiceMode={competition.byChoiceMode}
                isStartCpRequired={competition.startTimeMode === 'BY_START_STATION'}
              />
            )}
            {tab === 'runs' && (
              <RunsTab
                competitionId={competition.competitionId}
                competitionStatus={competition.competition.status}
                tabLeave={tabLeave}
              />
            )}
            {tab === 'results' && <ManageResultsTab competition={competition} />}
            {tab === 'links' && <LinkRequestsTab competitionId={competition.competitionId} />}
          </div>
        </>
      )}
    </div>
  )
}
