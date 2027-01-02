import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { EmptyState } from '../../components/EmptyState'
import { ErrorMessage } from '../../components/ErrorMessage'
import { Loading } from '../../components/Loading'
import { analytics } from '../../lib/analytics/analytics'
import { AnalyticsEvents } from '../../lib/analytics/events'
import { ranksByScore } from '../../lib/byChoiceMode'
import { competitionCourseFormat, groupDetailFormat } from '../../lib/courseFormat'
import { formatTime } from '../../lib/dateUtils'
import type { ParticipantGroupDetail } from '../../types/competition'
import type { OrienteeringParticipant, OrienteeringResult } from '../../types/participant'
import {
  compareResultsForProtocol,
  resultPlaceLabel,
  resultStatusColorClass,
  resultStatusLabel,
} from '../competitions/labels'
import { LinkSuggestionBanner } from '../participant-links/LinkSuggestionBanner'
import { useParticipants, useResults, useRuns } from './hooks'
import { RunTotalsView } from './RunTotalsView'
import { distanceIdFor, orderedRuns } from '../../lib/runTotals'
import { TeamStandingsView } from './TeamStandingsView'

const LIVE_STATUSES = new Set(['IN_PROGRESS', 'STARTED'])

interface ResultsTabProps {
  competitionId: string
  groups: ParticipantGroupDetail[]
  competitionStatus: string
  resultsStatus: string
  direction: string
  /** SCORE / MIN_CONTROLS — итог формата «по выбору». */
  byChoiceMode?: string
  /** В соревновании включён командный зачёт — показывается переключатель «Личный / Командный». */
  hasTeamScoring?: boolean
  /** Есть заходы (лабиринт) — вкладки «Итог» и заходы. */
  hasRuns?: boolean
}

/** Вкладка «Итог» среди вкладок заходов. */
const TOTAL_TAB = 'total'

export function ResultsTab({
  competitionId,
  groups,
  competitionStatus,
  resultsStatus,
  direction,
  byChoiceMode,
  hasTeamScoring = false,
  hasRuns = false,
}: ResultsTabProps) {
  const [showTeam, setShowTeam] = useState(false)
  const [runTab, setRunTab] = useState(TOTAL_TAB)
  const { data: runsData } = useRuns(competitionId, hasRuns)
  const competitionFormat = competitionCourseFormat(direction, byChoiceMode)
  const groupsById = new Map(groups.map((g) => [g.groupId, g]))
  const { data: results, isLoading, isError, error } = useResults(competitionId, competitionStatus)
  const { data: participants } = useParticipants(competitionId)

  if (isLoading) return <Loading />
  if (isError) return <ErrorMessage message={(error as Error).message} />
  if (!results || results.length === 0) return <EmptyState text="Результаты ещё не опубликованы" />

  const participantsById = new Map((participants ?? []).map((p) => [p.id, p]))
  const groupOrder = groups.map((g) => g.groupId)
  const runs = hasRuns && runsData && runsData.runs.length > 0 ? runsData : null
  const runList = orderedRuns(runs)
  const selectedRun = runs ? (runList.find((r) => r.id === runTab) ?? null) : null
  // С заходами вкладка захода показывает только его результаты и группы, которые его бегут.
  const visibleResults = selectedRun
    ? results.filter((r) => r.runId === selectedRun.id && distanceIdFor(runs!, selectedRun.id, r.groupId) != null)
    : results
  const resultsByGroup = new Map<number, OrienteeringResult[]>()
  for (const r of visibleResults) {
    const list = resultsByGroup.get(r.groupId) ?? []
    list.push(r)
    resultsByGroup.set(r.groupId, list)
  }
  const extraGroupIds = [...resultsByGroup.keys()].filter((id) => !groupOrder.includes(id))
  const sortedGroupIds = [...new Set([...groupOrder, ...extraGroupIds])].filter(
    (id) => (resultsByGroup.get(id)?.length ?? 0) > 0,
  )
  const groupNamesById = new Map(groups.map((g) => [g.groupId, g.title]))
  const isLive = LIVE_STATUSES.has(competitionStatus)

  function switchMode(team: boolean) {
    if (team && !showTeam) analytics.trackEvent(AnalyticsEvents.teamStandingsOpened(competitionId))
    setShowTeam(team)
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <LinkSuggestionBanner competitionId={competitionId} />
      {(isLive || resultsStatus === 'PRELIMINARY') && (
        <div className="flex gap-2">
          {isLive && (
            <span className="rounded-full bg-error/10 px-3 py-1 text-xs font-medium text-error">
              LIVE — обновляется автоматически
            </span>
          )}
          {resultsStatus === 'PRELIMINARY' && (
            <span className="rounded-full bg-surface-variant px-3 py-1 text-xs font-medium text-on-surface-variant">
              Результаты предварительные
            </span>
          )}
        </div>
      )}
      {hasTeamScoring && (
        <div className="flex gap-2">
          {[false, true].map((team) => (
            <button
              key={String(team)}
              type="button"
              onClick={() => switchMode(team)}
              className={`rounded-full border px-3 py-1 text-sm ${
                team === showTeam ? 'border-primary bg-primary text-on-primary' : 'border-outline text-fg'
              }`}
            >
              {team ? 'Командный' : 'Личный'}
            </button>
          ))}
        </div>
      )}
      {runs && (
        <div className="flex flex-wrap gap-2">
          {[{ id: TOTAL_TAB, title: 'Итог', counted: true }, ...runList].map((run) => (
            <button
              key={run.id}
              type="button"
              onClick={() => setRunTab(run.id)}
              className={`rounded-full border px-3 py-1 text-sm ${
                run.id === (selectedRun?.id ?? TOTAL_TAB) ? 'border-primary bg-primary text-on-primary' : 'border-outline text-fg'
              }`}
            >
              {run.counted ? run.title : `${run.title} (вне зачёта)`}
            </button>
          ))}
        </div>
      )}
      {runs && !selectedRun && !showTeam && (
        <RunTotalsView runs={runs} groups={groups} participants={participants ?? []} results={results} />
      )}
      {showTeam && <TeamStandingsView competitionId={competitionId} competitionStatus={competitionStatus} />}
      {!showTeam && (!runs || selectedRun) && sortedGroupIds.map((groupId) => {
        // Место есть только у FINISHED: OVERTIME и снятые уходят в конец, участник вне конкурса
        // стоит среди финишировавших по своему результату.
        // Формат — у каждой группы свой (по её дистанции). Колонка очков и график набора очков —
        // только в score-О; в «по выбору» с минимумом КП нет ни баллов, ни общего порядка КП,
        // поэтому нет и графика.
        const format = groupDetailFormat(groupsById.get(groupId), competitionFormat)
        const isByChoice = ranksByScore(format.direction, format.byChoiceMode)
        const hasGraph = format.direction !== 'BY_CHOICE' || isByChoice
        const groupResults = [...(resultsByGroup.get(groupId) ?? [])].sort(compareResultsForProtocol(isByChoice))
        return (
          <GroupResultsCard
            key={groupId}
            competitionId={competitionId}
            groupId={groupId}
            groupTitle={groupNamesById.get(groupId) ?? `Группа ${groupId}`}
            groupResults={groupResults}
            isByChoice={isByChoice}
            hasGraph={hasGraph}
            participantsById={participantsById}
            runId={selectedRun?.id}
          />
        )
      })}
    </div>
  )
}

interface GroupResultsCardProps {
  competitionId: string
  groupId: number
  groupTitle: string
  groupResults: OrienteeringResult[]
  isByChoice: boolean
  hasGraph: boolean
  participantsById: Map<string, OrienteeringParticipant>
  /** Открытый заход (лабиринт): сплиты и график — по нему. */
  runId?: string
}

function GroupResultsCard({ competitionId, groupId, groupTitle, groupResults, isByChoice, hasGraph, participantsById, runId }: GroupResultsCardProps) {
  const navigate = useNavigate()
  const hasSplits = groupResults.some((r) => r.splits && r.splits.length > 0)

  // Лабиринт: сплиты, таблица и график — по открытому заходу.
  const runQuery = runId ? `?run=${runId}` : ''

  function openParticipantSplits(participantId: string) {
    navigate(`/competition/${competitionId}/participant/${participantId}/splits${runQuery}`)
  }

  return (
    <div className="rounded-lg border border-outline-variant bg-surface p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-fg">{groupTitle}</h3>
        {hasSplits && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                analytics.trackEvent(AnalyticsEvents.groupSplitsTableOpened(String(groupId), competitionId))
                navigate(`/competition/${competitionId}/group/${groupId}/splits${runQuery}`)
              }}
              className="rounded-md border border-outline px-2 py-1 text-xs text-fg"
            >
              Сплиты
            </button>
            {hasGraph && (
            <button
              type="button"
              onClick={() => {
                const graphEvent = isByChoice ? AnalyticsEvents.scoreGraphOpened : AnalyticsEvents.raceGraphOpened
                analytics.trackEvent(graphEvent(String(groupId), competitionId))
                navigate(`/competition/${competitionId}/group/${groupId}/${isByChoice ? 'score-graph' : 'race-graph'}${runQuery}`)
              }}
              className="rounded-md border border-outline px-2 py-1 text-xs text-fg"
            >
              График
            </button>
            )}
          </div>
        )}
      </div>
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-outline-variant text-left text-xs text-on-surface-variant">
            <th className="py-1 pr-2 font-normal">#</th>
            <th className="py-1 pr-2 font-normal">Участник</th>
            {isByChoice && <th className="py-1 pr-2 font-normal">Очки</th>}
            <th className="py-1 pr-2 font-normal">Время</th>
            <th className="py-1 font-normal">Статус</th>
          </tr>
        </thead>
        <tbody>
          {groupResults.map((result) => {
            const participant = participantsById.get(result.participantId)
            const name = participant ? `${participant.lastName} ${participant.firstName}` : `Участник ${result.participantId}`
            return (
              <tr
                key={result.id}
                onClick={() => openParticipantSplits(result.participantId)}
                className="cursor-pointer border-b border-outline-variant last:border-0 hover:bg-surface-variant/40"
              >
                <td className="py-2 pr-2 text-fg">{resultPlaceLabel(result, participant)}</td>
                <td className="py-2 pr-2">
                  <div className="text-fg">{name}</div>
                  {participant?.startNumber && (
                    <div className="text-xs text-on-surface-variant">№{participant.startNumber}</div>
                  )}
                </td>
                {isByChoice && <td className="py-2 pr-2 text-fg">{result.totalScore ?? '—'}</td>}
                <td className="py-2 pr-2 text-fg">
                  {result.totalTime != null ? formatTime(result.totalTime) : '—'}
                  {/* Штраф за ошибки отметки (лабиринт): в итог входит время + штраф. */}
                  {result.penaltyTime > 0 && result.status === 'FINISHED' && (
                    <div className="text-xs text-error">штраф +{formatTime(result.penaltyTime)}</div>
                  )}
                </td>
                <td className={`py-2 text-xs font-medium ${resultStatusColorClass(result.status)}`}>
                  {resultStatusLabel(result.status)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
