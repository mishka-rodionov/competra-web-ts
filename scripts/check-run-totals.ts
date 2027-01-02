/**
 * Проверка TypeScript-порта итога соревнования с заходами (`src/lib/runTotals.ts`) на тех же примерах,
 * что `RunTotalsTest` в competra-android (`:domain`) и тесты `computeRunTotals` в eSport.
 * Запуск: `pnpm check:run-totals`.
 */
import { aggregateRunStatus, computeRunTotals, sameRuns, type RunResultLike } from '../src/lib/runTotals.ts'

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a !== e) {
    failures++
    console.error(`✗ ${name}: ожидалось ${e}, получено ${a}`)
  } else {
    console.log(`✓ ${name}`)
  }
}
const r = (participantId: string, runId: string, status: string, totalTime: number | null, penaltyTime = 0): RunResultLike => ({
  participantId,
  runId,
  status,
  totalTime,
  penaltyTime,
})

{
  const totals = computeRunTotals(['r1', 'r2'], ['a', 'b', 'c'], [
    r('a', 'r1', 'FINISHED', 60, 30),
    r('a', 'r2', 'FINISHED', 50),
    r('b', 'r1', 'FINISHED', 70),
    r('b', 'r2', 'FINISHED', 70),
    r('c', 'r1', 'FINISHED', 100),
    r('c', 'r2', 'FINISHED', 100),
  ])
  check('сумма со штрафом: порядок', totals.map((t) => t.participantId), ['a', 'b', 'c'])
  check('сумма со штрафом: суммы', totals.map((t) => t.totalSeconds), [140, 140, 200])
  check('равные суммы делят место', totals.map((t) => t.rank), [1, 1, 3])
}
{
  const totals = computeRunTotals(['r2'], ['a'], [r('a', 'r1', 'DSQ', null), r('a', 'r2', 'FINISHED', 50)])
  check('незачётный заход не учитывается', [totals[0].status, totals[0].totalSeconds, totals[0].rank], ['FINISHED', 50, 1])
}
{
  const totals = computeRunTotals(['r1', 'r2'], ['a', 'b', 'c', 'd'], [
    r('a', 'r1', 'FINISHED', 60),
    r('b', 'r1', 'FINISHED', 60),
    r('b', 'r2', 'DSQ', null),
    r('c', 'r1', 'FINISHED', 60),
    r('c', 'r2', 'FINISHED', 60),
  ])
  const byId = new Map(totals.map((t) => [t.participantId, t]))
  check('нет захода — DNF', byId.get('a')!.status, 'DNF')
  check('есть DSQ — DSQ', byId.get('b')!.status, 'DSQ')
  check('ничего — DNS', byId.get('d')!.status, 'DNS')
  check('место только у прошедших все', [byId.get('c')!.rank, byId.get('a')!.rank], [1, null])
  check('частичная сумма', [byId.get('a')!.totalSeconds, byId.get('d')!.totalSeconds], [60, null])
  check('с местом первыми', totals[0].participantId, 'c')
}
{
  const totals = computeRunTotals(['r1'], ['a', 'b'], [r('a', 'r1', 'FINISHED', 40), r('b', 'r1', 'FINISHED', 60)], new Set(['a']))
  const byId = new Map(totals.map((t) => [t.participantId, t]))
  check('вне конкурса без места и не занимает место', [byId.get('a')!.rank, byId.get('b')!.rank], [null, 1])
}
check('статусы: все FINISHED', aggregateRunStatus(['FINISHED', 'FINISHED']), 'FINISHED')
check('статусы: DSQ важнее OVERTIME', aggregateRunStatus(['OVERTIME', 'DSQ']), 'DSQ')
check('статусы: OVERTIME', aggregateRunStatus(['OVERTIME', null]), 'OVERTIME')
check('статусы: не начат — DNS', aggregateRunStatus([null, 'DNS', 'REGISTERED']), 'DNS')
check('статусы: начат, не закончен — DNF', aggregateRunStatus(['FINISHED', null]), 'DNF')
{
  const totals = computeRunTotals([], ['a'], [])
  check('без зачётных заходов — DNS без места', [totals[0].status, totals[0].rank], ['DNS', null])
}

{
  const run = (id: string, orderIndex: number, title = id) => ({ id, orderIndex, title, counted: true })
  const cell = (runId: string, groupId: number, distanceId: number) => ({ runId, groupId, distanceId })
  const saved = { runs: [run('r1', 1), run('r2', 2)], groupDistances: [cell('r1', 1, 10), cell('r2', 1, 20)] }
  check('правки: порядок клеток не важен', sameRuns(saved, { ...saved, groupDistances: [...saved.groupDistances].reverse() }), true)
  check('правки: заходы пришли не по порядку', sameRuns(saved, { ...saved, runs: [...saved.runs].reverse() }), true)
  check('правки: заходы поменяли местами', sameRuns(saved, { ...saved, runs: [run('r2', 1), run('r1', 2)] }), false)
  check('правки: название', sameRuns(saved, { ...saved, runs: [run('r1', 1, 'Утро'), run('r2', 2)] }), false)
  check('правки: дистанция группы', sameRuns(saved, { ...saved, groupDistances: [cell('r1', 1, 10), cell('r2', 1, 30)] }), false)
}

if (failures > 0) {
  console.error(`Провалено проверок: ${failures}`)
  process.exit(1)
}
console.log('Все проверки итога по заходам пройдены')
