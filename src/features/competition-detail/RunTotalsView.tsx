import { formatTime } from '../../lib/dateUtils'
import { computeRunTotals, countedRunIdsOfGroup, runsOfGroup } from '../../lib/runTotals'
import type { ParticipantGroupDetail } from '../../types/competition'
import type { OrienteeringParticipant, OrienteeringResult } from '../../types/participant'
import type { CompetitionRuns } from '../../types/runs'
import { resultStatusLabel } from '../competitions/labels'

interface RunTotalsViewProps {
  runs: CompetitionRuns
  groups: ParticipantGroupDetail[]
  participants: OrienteeringParticipant[]
  results: OrienteeringResult[]
}

/** Ячейка захода: «1:42», «1:42 (+0:30)», статус или «—» без результата. */
function runCellText(result: OrienteeringResult | undefined): string {
  if (!result) return '—'
  if (result.status !== 'FINISHED') return resultStatusLabel(result.status)
  const time = result.totalTime != null ? formatTime(result.totalTime) : '—'
  return result.penaltyTime > 0 ? `${time} (+${formatTime(result.penaltyTime)})` : time
}

/**
 * «Итог» соревнования с заходами: по группам — место, участник, время в каждом заходе (со штрафом) и
 * сумма зачётных заходов. Место — только у финишировавших во всех зачётных заходах (lib/runTotals).
 * Аналог Android — `RunStandingsContent`.
 */
export function RunTotalsView({ runs, groups, participants, results }: RunTotalsViewProps) {
  const live = results.filter((r) => r.runId != null)
  return (
    <div className="flex flex-col gap-3">
      {groups.map((group) => {
        const groupRuns = runsOfGroup(runs, group.groupId)
        const groupParticipants = participants.filter((p) => p.groupId === group.groupId)
        if (groupRuns.length === 0 || groupParticipants.length === 0) return null
        const ids = new Set(groupParticipants.map((p) => p.id))
        const groupResults = live.filter((r) => ids.has(r.participantId))
        const totals = computeRunTotals(
          countedRunIdsOfGroup(runs, group.groupId),
          groupParticipants.map((p) => p.id),
          groupResults,
          new Set(groupParticipants.filter((p) => p.isOutOfCompetition).map((p) => p.id)),
        )
        const participantsById = new Map(groupParticipants.map((p) => [p.id, p]))
        const resultFor = (participantId: string, runId: string) =>
          groupResults.find((r) => r.participantId === participantId && r.runId === runId)
        return (
          <div key={group.groupId} className="overflow-x-auto rounded-lg border border-outline-variant bg-surface p-4">
            <h3 className="mb-2 text-sm font-semibold text-fg">{group.title}</h3>
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b border-outline-variant text-left text-xs text-on-surface-variant">
                  <th className="py-1 pr-2 font-normal">#</th>
                  <th className="py-1 pr-2 font-normal">Участник</th>
                  {groupRuns.map((run) => (
                    <th key={run.id} className="py-1 pr-2 font-normal">
                      {run.title}
                      {!run.counted && ' (вне зачёта)'}
                    </th>
                  ))}
                  <th className="py-1 font-normal">Итог</th>
                </tr>
              </thead>
              <tbody>
                {totals.map((total) => {
                  const p = participantsById.get(total.participantId)
                  if (!p) return null
                  return (
                    <tr key={total.participantId} className="border-b border-outline-variant last:border-0">
                      <td className="py-2 pr-2 text-fg">{total.rank ?? (p.isOutOfCompetition ? 'ВК' : '—')}</td>
                      <td className="py-2 pr-2 text-fg">
                        {p.lastName} {p.firstName}
                      </td>
                      {groupRuns.map((run) => (
                        <td key={run.id} className="py-2 pr-2 whitespace-nowrap text-fg">
                          {runCellText(resultFor(p.id, run.id))}
                        </td>
                      ))}
                      <td className="py-2 font-semibold whitespace-nowrap text-fg">
                        {total.status === 'FINISHED' && total.totalSeconds != null
                          ? formatTime(total.totalSeconds)
                          : resultStatusLabel(total.status)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      })}
    </div>
  )
}
