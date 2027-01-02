import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CompetitionPageHeader } from '../components/CompetitionPageHeader'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import { useCompetitionDetail, useDistances, useParticipants, useResults, useRuns } from '../features/competition-detail/hooks'
import { resultPlaceLabel, resultStatusLabel } from '../features/competitions/labels'
import { ParticipantLinkActions } from '../features/participant-links/ParticipantLinkActions'
import { formatTime } from '../lib/dateUtils'
import { distanceIdFor } from '../lib/runTotals'
import { partitionSplitsByStart } from '../lib/splitsTable'

export function ParticipantSplitsPage() {
  const { id, participantId } = useParams<{ id: string; participantId: string }>()
  const competitionId = id!
  const navigate = useNavigate()
  // Лабиринт: у участника результат в каждом заходе, заход приходит из вкладки результатов (?run=…).
  const [searchParams] = useSearchParams()
  const runId = searchParams.get('run')

  const { data: detail, isLoading: detailLoading } = useCompetitionDetail(competitionId)
  const { data: participants, isLoading: participantsLoading, isError, error } = useParticipants(competitionId)
  const { data: results, isLoading: resultsLoading } = useResults(competitionId, '')
  const { data: distances } = useDistances(competitionId)
  const { data: runs } = useRuns(competitionId, runId != null)

  const participant = participants?.find((p) => p.id === participantId)
  const result = results?.find((r) => r.participantId === participantId && (runId == null || r.runId === runId))
  const isLoading = detailLoading || participantsLoading || resultsLoading

  const group = detail?.participantGroups.find((g) => g.groupId === participant?.groupId)
  const run = runs?.runs.find((r) => r.id === runId)
  // В заходе у группы своя дистанция — по ней и определяется финишный КП.
  const distanceId = runs && runId != null && participant ? distanceIdFor(runs, runId, participant.groupId) : group?.distanceId
  const distance = distances?.find((d) => d.id === distanceId)
  const finishControlPoint = distance?.finishControlPoint ?? null

  const startTs = result?.startTime ?? participant?.startTime ?? null
  const { preStart, race: splits } = partitionSplitsByStart(result?.splits, startTs)

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <CompetitionPageHeader title="Сплиты участника" competitionTitle={detail?.title} onBack={() => navigate(-1)} />

      {isLoading ? (
        <Loading />
      ) : isError || !participant ? (
        <ErrorMessage message={isError ? (error as Error).message : 'Участник не найден'} />
      ) : (
        <div className="flex flex-col gap-3 p-4">
          <div className="rounded-lg border border-outline-variant bg-surface p-4">
            <p className="text-base font-medium text-fg">{`${participant.lastName} ${participant.firstName}`.trim()}</p>
            {participant.startNumber && <p className="text-sm text-on-surface-variant">№{participant.startNumber}</p>}
            {participant.groupName && <p className="text-sm text-on-surface-variant">{participant.groupName}</p>}
            {run && <p className="text-sm text-on-surface-variant">{run.title}</p>}
          </div>

          <ParticipantLinkActions
            participant={participant}
            participants={participants ?? []}
            label={[
              `${participant.lastName} ${participant.firstName}`.trim(),
              participant.groupName,
              participant.isOutOfCompetition
                ? 'вне конкурса'
                : result && resultPlaceLabel(result) !== '—'
                  ? `${resultPlaceLabel(result)} место`
                  : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          />

          {result && (
            <div className="flex justify-between rounded-lg border border-outline-variant bg-surface p-4">
              <SummaryColumn label="Место" value={resultPlaceLabel(result, participant)} />
              <SummaryColumn label="Общее время" value={result.totalTime != null ? formatTime(result.totalTime) : '—'} />
              <SummaryColumn label="Статус" value={resultStatusLabel(result.status)} />
            </div>
          )}

          <h2 className="pt-1 text-sm font-medium text-fg">Сплиты по пунктам</h2>
          <hr className="border-outline-variant" />

          {splits.length === 0 || startTs == null ? (
            <p className="pt-2 text-base text-on-surface-variant">Сплиты отсутствуют</p>
          ) : (
            <table className="w-full border-collapse text-sm tabular-nums">
              <thead>
                <tr className="border-b border-outline-variant text-left text-xs text-on-surface-variant">
                  <th className="w-16 py-1.5 pl-1 pr-2 font-normal">№</th>
                  <th className="w-12 py-1.5 pr-2 font-normal">КП</th>
                  <th className="py-1.5 pr-3 text-right font-normal">Сплит</th>
                  <th className="py-1.5 pr-1 text-right font-normal">Время</th>
                </tr>
              </thead>
              <tbody>
                {/* Отметки до старта (например, финишной станции в стартовом городке) — в гонку не входят,
                    но показываем их приглушённо, чтобы организатор видел содержимое чипа целиком. */}
                {startTs != null &&
                  preStart.map((split, i) => (
                    <tr key={`pre-${i}`} className="border-b border-outline-variant text-on-surface-variant">
                      <td className="py-1.5 pl-1 pr-2 text-xs whitespace-nowrap">До старта</td>
                      <td className="py-1.5 pr-2 text-base">{split.controlPoint}</td>
                      <td className="py-1.5 pr-3 text-right text-base">—</td>
                      <td className="py-1.5 pr-1 text-right text-base">{formatTime((split.timestamp - startTs) / 1000)}</td>
                    </tr>
                  ))}
                {splits.map((split, i) => {
                  const prevTs = i === 0 ? startTs : splits[i - 1].timestamp
                  const legSeconds = (split.timestamp - prevTs) / 1000
                  const cumulSeconds = (split.timestamp - startTs) / 1000
                  const isFinish =
                    finishControlPoint != null ? split.controlPoint === finishControlPoint : i === splits.length - 1
                  return (
                    <tr
                      key={i}
                      className={`border-b border-outline-variant last:border-0 ${i % 2 === 0 ? 'bg-surface' : 'bg-surface-variant/40'}`}
                    >
                      <td
                        className={`py-1.5 pl-1 pr-2 text-base whitespace-nowrap ${isFinish ? 'font-semibold text-primary' : 'text-on-surface-variant'}`}
                      >
                        {isFinish ? 'Финиш' : i + 1}
                      </td>
                      <td className="py-1.5 pr-2 text-base text-fg">{split.controlPoint}</td>
                      <td className="py-1.5 pr-3 text-right text-base text-fg">{formatTime(legSeconds)}</td>
                      <td className={`py-1.5 pr-1 text-right text-base ${isFinish ? 'font-semibold text-fg' : 'text-fg'}`}>
                        {formatTime(cumulSeconds)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}

function SummaryColumn({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className="text-xs text-on-surface-variant">{label}</span>
      <span className="text-sm font-medium tabular-nums text-fg">{value}</span>
    </div>
  )
}
