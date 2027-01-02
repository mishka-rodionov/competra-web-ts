import { useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { CompetitionPageHeader } from '../components/CompetitionPageHeader'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import { useCompetitionDetail, useDistances, useParticipants, useResults, useSelectedRun } from '../features/competition-detail/hooks'
import { resultPlaceLabel } from '../features/competitions/labels'
import { ranksByScore } from '../lib/byChoiceMode'
import { competitionCourseFormat, groupDetailFormat } from '../lib/courseFormat'
import { formatTime } from '../lib/dateUtils'
import { courseIdOf, resultsOfRun } from '../lib/runTotals'
import { buildSplitsTable, sortedForResults } from '../lib/splitsTable'
import type { SplitsTableRow } from '../types/splits'

function formatKm(meters: number): string {
  const roundedTenths = Math.round(meters / 100)
  const km = Math.trunc(roundedTenths / 10)
  const tenths = roundedTenths % 10
  return `${km}.${tenths} км`
}

function formatPace(minPerKm: number): string {
  const totalSeconds = Math.max(0, Math.trunc(minPerKm * 60))
  const minutes = Math.trunc(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

function scoreLabel(row: SplitsTableRow): string {
  const netScore = row.result?.totalScore ?? 0
  const penalty = row.result?.scorePenalty ?? 0
  const rawScore = row.rawScore ?? netScore + penalty
  return penalty > 0 ? `${rawScore} - ${penalty} (штраф) = ${netScore}` : `${netScore} очков`
}

export function GroupSplitsTablePage() {
  const { id, groupId } = useParams<{ id: string; groupId: string }>()
  const competitionId = id!
  const numericGroupId = Number(groupId)
  const navigate = useNavigate()

  const { data: detail, isLoading: detailLoading, isError, error } = useCompetitionDetail(competitionId)
  const { data: participants, isLoading: participantsLoading } = useParticipants(competitionId)
  const { data: results, isLoading: resultsLoading } = useResults(competitionId, detail?.status ?? '')
  const { data: distances } = useDistances(competitionId)
  const { runId, runs, run, isLoading: runsLoading } = useSelectedRun(competitionId)

  const group = detail?.participantGroups.find((g) => g.groupId === numericGroupId)
  // Формат группы — по её дистанции (сервер присылает эффективный), иначе соревнования.
  const format = groupDetailFormat(group, competitionCourseFormat(detail?.direction, detail?.byChoiceMode))
  const isByChoice = format.direction === 'BY_CHOICE'
  // Под именем — баллы в score-О или время в «по выбору» с минимумом КП (колонки по позиции у обоих).
  const showsScore = ranksByScore(format.direction, format.byChoiceMode)
  // Лабиринт: результаты и дистанция — открытого захода.
  const distanceId = courseIdOf(runs, runId, numericGroupId, group?.distanceId)
  const title = `Сплиты: ${group?.title ?? ''}${run ? ` · ${run.title}` : ''}`
  const isLoading = detailLoading || participantsLoading || resultsLoading || runsLoading

  const table = useMemo(() => {
    if (!participants || !results || !detail) return null
    const groupParticipants = participants.filter((p) => p.groupId === numericGroupId)
    const distance = distances?.find((d) => d.id === distanceId)
    // Сортировка по баллам — только в score-О; «по выбору» с минимумом КП — по времени, как и места.
    const runResults = resultsOfRun(results, runId)
    const sorted = sortedForResults(groupParticipants, runResults, showsScore ? 'BY_CHOICE' : 'FORWARD')
    return buildSplitsTable(sorted, runResults, distance, format.direction)
  }, [participants, results, detail, distances, distanceId, runId, numericGroupId, format.direction, showsScore])

  if (isLoading) return <Loading />
  if (isError) return <ErrorMessage message={(error as Error).message} />

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <CompetitionPageHeader title={title} competitionTitle={detail?.title} onBack={() => navigate(-1)} />

      {!table || table.rows.length === 0 || table.columns.length === 0 ? (
        <p className="p-4 text-on-surface-variant">Сплиты по группе отсутствуют</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="border-collapse text-sm tabular-nums">
            <thead>
              <tr>
                <th className="sticky left-0 w-36 bg-bg" />
                {table.columns.map((column) => (
                  <th key={column.positionIndex} className="w-19 px-1 py-1 text-center text-xs font-normal text-on-surface-variant">
                    {isByChoice ? `#${column.positionIndex}` : `#${column.positionIndex} (КП${column.controlPoint})`}
                  </th>
                ))}
                {isByChoice && <th className="w-19 px-1 py-1 text-center text-xs font-normal text-on-surface-variant">Дистанция</th>}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, index) => (
                // Чётные строки — полностью непрозрачный bg-surface-variant, а не .../30: sticky-ячейка с именем
                // наследует этот же цвет (bg-inherit), и при частичной прозрачности сквозь неё было видно
                // горизонтально проскроленные ячейки сплитов позади неё.
                <tr key={row.participant.id} className={index % 2 === 0 ? 'bg-surface' : 'bg-surface-variant'}>
                  <td className="sticky left-0 w-36 bg-inherit px-1 py-1.5 align-top">
                    <div className="font-medium text-fg">{`${row.participant.lastName} ${row.participant.firstName}`.trim()}</div>
                    {isByChoice && (
                      <div className="text-xs text-on-surface-variant">
                        {showsScore ? scoreLabel(row) : row.result?.totalTime != null ? formatTime(row.result.totalTime) : ''}
                      </div>
                    )}
                    {row.result && resultPlaceLabel(row.result, row.participant) !== '—' && (
                      <div className="text-xs text-on-surface-variant">
                        {row.participant.isOutOfCompetition ? 'Вне конкурса' : `Место ${resultPlaceLabel(row.result)}`}
                      </div>
                    )}
                  </td>
                  {row.cells.map((cell, i) => (
                    <td key={i} className="w-19 px-1 py-1.5 text-center align-top">
                      {isByChoice && cell.controlPoint != null && (
                        <div className="text-[10px] text-on-surface-variant">КП{cell.controlPoint}</div>
                      )}
                      <div className={cell.isBestLeg ? 'text-base font-bold text-primary' : 'text-base font-semibold text-fg'}>
                        {cell.deltaSeconds != null ? formatTime(cell.deltaSeconds) : '—'}
                      </div>
                      <div className="text-[11px] text-on-surface-variant">
                        {cell.cumulativeSeconds != null ? formatTime(cell.cumulativeSeconds) : '—'}
                      </div>
                      {!isByChoice && cell.paceMinPerKm != null && (
                        <div className="text-[11px] text-on-surface-variant">{formatPace(cell.paceMinPerKm)}/км</div>
                      )}
                    </td>
                  ))}
                  {isByChoice && (
                    <td className="w-19 px-1 py-1.5 text-center align-top text-fg">
                      {row.totalDistanceMeters != null ? formatKm(row.totalDistanceMeters) : '—'}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
