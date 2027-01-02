import type { CompetitionRun, CompetitionRuns } from '../types/runs'

/** Результат захода — поля, нужные для итога (подмножество OrienteeringResult). */
export interface RunResultLike {
  participantId: string
  runId?: string | null
  status: string
  /** Секунды. */
  totalTime: number | null
  /** Штраф, секунды. */
  penaltyTime: number
}

/**
 * Итог участника по зачётным заходам группы.
 *
 * @property status FINISHED — все зачётные заходы финишированы; иначе «худший» статус.
 * @property totalSeconds сумма (время + штраф) финишированных зачётных заходов; null — ни одного.
 * @property rank место; только у FINISHED и не вне конкурса.
 */
export interface RunTotal {
  participantId: string
  status: string
  totalSeconds: number | null
  rank: number | null
  finishedRuns: number
}

/**
 * «Худший» статус по зачётным заходам (null — результата нет): все FINISHED → FINISHED; есть DSQ →
 * DSQ; есть OVERTIME → OVERTIME; ни один заход не начат (нет результата, DNS, REGISTERED) → DNS; иначе DNF.
 */
export function aggregateRunStatus(statuses: (string | null)[]): string {
  if (statuses.length > 0 && statuses.every((s) => s === 'FINISHED')) return 'FINISHED'
  if (statuses.some((s) => s === 'DSQ')) return 'DSQ'
  if (statuses.some((s) => s === 'OVERTIME')) return 'OVERTIME'
  if (statuses.every((s) => s == null || s === 'DNS' || s === 'REGISTERED')) return 'DNS'
  return 'DNF'
}

/** Места с делением: равные значения — одно место, следующее пропускается (1, 1, 3). */
function competitionRanks(values: number[]): number[] {
  return values.map((v, i) => (i > 0 && values[i - 1] === v ? -1 : i + 1)).reduce<number[]>((acc, r, i) => {
    acc.push(r === -1 ? acc[i - 1] : r)
    return acc
  }, [])
}

/**
 * Итог соревнования с заходами для участников одной группы:
 * итог = Σ (totalTime + penaltyTime) по зачётным заходам.
 *
 * - Место — только у тех, кто во всех зачётных заходах FINISHED, и не вне конкурса.
 * - Равные суммы делят место (1, 1, 3).
 * - Порядок: с местом (по месту), затем остальные — по числу финишированных заходов и сумме.
 *
 * Порт `computeRunTotals` из eSport (`domain/orienteering/RunStandings.kt`) и Android
 * (`:domain`, `RunTotals.kt`): меняешь здесь — поменяй и там. Проверка: `pnpm check:run-totals`.
 */
export function computeRunTotals(
  countedRunIds: string[],
  participantIds: string[],
  results: RunResultLike[],
  outOfCompetitionIds: Set<string> = new Set(),
): RunTotal[] {
  const counted = new Set(countedRunIds)
  const byParticipant = new Map<string, RunResultLike[]>()
  for (const r of results) {
    if (r.runId == null || !counted.has(r.runId)) continue
    const list = byParticipant.get(r.participantId) ?? []
    list.push(r)
    byParticipant.set(r.participantId, list)
  }
  const all = [...new Set([...participantIds, ...byParticipant.keys()])]
  const raw: RunTotal[] = all.map((participantId) => {
    const own = new Map((byParticipant.get(participantId) ?? []).map((r) => [r.runId!, r]))
    const finished = [...own.values()].filter((r) => r.status === 'FINISHED' && r.totalTime != null)
    return {
      participantId,
      status: countedRunIds.length === 0 ? 'DNS' : aggregateRunStatus(countedRunIds.map((id) => own.get(id)?.status ?? null)),
      totalSeconds: finished.length > 0 ? finished.reduce((sum, r) => sum + r.totalTime! + r.penaltyTime, 0) : null,
      rank: null,
      finishedRuns: finished.length,
    }
  })
  const rankable = raw
    .filter((t) => t.status === 'FINISHED' && t.totalSeconds != null && !outOfCompetitionIds.has(t.participantId))
    .sort((a, b) => a.totalSeconds! - b.totalSeconds!)
  const rankableIds = new Set(rankable.map((t) => t.participantId))
  const ranks = competitionRanks(rankable.map((t) => t.totalSeconds!))
  const rest = raw
    .filter((t) => !rankableIds.has(t.participantId))
    .sort(
      (a, b) =>
        Number(b.status === 'FINISHED') - Number(a.status === 'FINISHED') ||
        b.finishedRuns - a.finishedRuns ||
        (a.totalSeconds ?? Number.POSITIVE_INFINITY) - (b.totalSeconds ?? Number.POSITIVE_INFINITY),
    )
  return [...rankable.map((t, i) => ({ ...t, rank: ranks[i] })), ...rest]
}

/** Заходы по порядку. */
export function orderedRuns(runs: CompetitionRuns | undefined | null): CompetitionRun[] {
  return [...(runs?.runs ?? [])].sort((a, b) => a.orderIndex - b.orderIndex)
}

/** Заходы и сетка те же: порядок клеток сетки не важен, порядок заходов — важен. */
export function sameRuns(a: CompetitionRuns, b: CompetitionRuns): boolean {
  const key = (runs: CompetitionRuns) =>
    JSON.stringify([
      orderedRuns(runs).map((r) => [r.id, r.title, r.counted]),
      runs.groupDistances.map((c) => `${c.runId}|${c.groupId}|${c.distanceId}`).sort(),
    ])
  return key(a) === key(b)
}

/** Дистанция группы в заходе; null — группа в этом заходе не бежит. */
export function distanceIdFor(runs: CompetitionRuns, runId: string, groupId: number): number | null {
  return runs.groupDistances.find((c) => c.runId === runId && c.groupId === groupId)?.distanceId ?? null
}

/** Результаты открытого захода; без захода ([runId] = null) — все. */
export function resultsOfRun<T extends { runId?: string | null }>(results: T[], runId: string | null): T[] {
  return runId == null ? results : results.filter((r) => r.runId === runId)
}

/** Дистанция, которую бежит группа: в заходе [runId] — по сетке заходов, иначе [groupDistanceId] самой группы. */
export function courseIdOf(
  runs: CompetitionRuns | undefined,
  runId: string | null,
  groupId: number,
  groupDistanceId: number | null | undefined,
): number | null {
  if (runId == null) return groupDistanceId ?? null
  return runs ? distanceIdFor(runs, runId, groupId) : null
}

/** Заходы, в которых бежит группа, по порядку. */
export function runsOfGroup(runs: CompetitionRuns, groupId: number): CompetitionRun[] {
  const ids = new Set(runs.groupDistances.filter((c) => c.groupId === groupId).map((c) => c.runId))
  return orderedRuns(runs).filter((r) => ids.has(r.id))
}

/** Зачётные заходы группы — по ним считается итог. */
export function countedRunIdsOfGroup(runs: CompetitionRuns, groupId: number): string[] {
  return runsOfGroup(runs, groupId)
    .filter((r) => r.counted)
    .map((r) => r.id)
}

/**
 * Заходы нового лабиринта: [count] зачётных заходов «Заход 1»… и быстрое заполнение сетки — заход k
 * получает k-ю дистанцию по порядку (по кругу) для всех групп. Как `defaultLabyrinthRuns` в Android.
 */
export function defaultLabyrinthRuns(groupIds: number[], distanceIds: number[], count: number): CompetitionRuns {
  const runs: CompetitionRun[] = Array.from({ length: count }, (_, i) => ({
    id: crypto.randomUUID(),
    orderIndex: i + 1,
    title: `Заход ${i + 1}`,
    counted: true,
  }))
  const groupDistances =
    distanceIds.length === 0
      ? []
      : runs.flatMap((run, i) => groupIds.map((groupId) => ({ runId: run.id, groupId, distanceId: distanceIds[i % distanceIds.length] })))
  return { runs, groupDistances }
}
