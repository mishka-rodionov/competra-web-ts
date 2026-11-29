/**
 * Сверка TypeScript-порта календаря и статистики дневника (`src/lib/diaryStats.ts`) с Android на общих
 * тестовых примерах. Ожидаемые значения посчитаны вручную; копия файла — `domain/src/test/resources/diary/
 * stats-fixtures.json` в competra-android (`DiaryStatsFixturesTest`). Запуск: `pnpm check:diary-stats`.
 */
import { readFileSync } from 'node:fs'
import { heartRateZones } from '../src/lib/heartRate.ts'
import {
  cumulativeVolume,
  groupByWeeks,
  monthGrid,
  percentChange,
  periodOf,
  previousPeriod,
  shiftPeriod,
  summarize,
  volumeBuckets,
  weekOf,
  workoutsIn,
  type DiaryPeriodType,
  type SportTotals,
  type StatsWorkout,
} from '../src/lib/diaryStats.ts'

interface FixtureWorkout extends Omit<StatsWorkout, 'heartRateEncoded'> {
  hrEncoded: string | null
}
type Totals = SportTotals
interface Summary extends Totals {
  bySport: Record<string, Totals>
  timeInZonesSec: number[] | null
  workoutsWithHeartRate: number
}
interface Case {
  name: string
  timeZone: string
  period: { type: DiaryPeriodType; anchor: string }
  zones: { maxHeartRate: number; restingHeartRate: number | null } | null
  workouts: FixtureWorkout[]
  expected: {
    inPeriodIds: number[]
    summary: Summary
    change: Record<keyof Totals, number | null>
    buckets: {
      count: number
      first: { start: string; end: string }
      last: { start: string; end: string }
      nonEmpty: { index: number; start: string; end: string; bySport: Record<string, Totals> }[]
    }
    cumulative: { dayIndex: number; durationSeconds: number; distanceMeters: number }[]
  }
}
interface Fixtures {
  weekOf: { date: string; start: string; end: string }[]
  periods: { type: DiaryPeriodType; anchor: string; start: string; end: string; previousStart: string; previousEnd: string }[]
  monthGrid: { month: string; weekStarts: string[] }[]
  percentChange: [number, number, number | null][]
  cases: Case[]
  listGroups: {
    name: string
    timeZone: string
    today: string
    workouts: FixtureWorkout[]
    expected: { upcomingIds: number[]; weeks: { start: string; end: string; ids: number[]; totals: Totals }[]; undatedIds: number[] }
  }[]
}

const fixtures = JSON.parse(readFileSync(new URL('./diary-stats-fixtures.json', import.meta.url), 'utf8')) as Fixtures
const failures: string[] = []
let checks = 0

function eq(name: string, what: string, expected: unknown, actual: unknown) {
  checks++
  const e = JSON.stringify(expected)
  const a = JSON.stringify(actual)
  if (e !== a) failures.push(`${name}: ${what} ожидалось ${e}, получено ${a}`)
}

const toWorkout = (w: FixtureWorkout): StatsWorkout => ({ ...w, heartRateEncoded: w.hrEncoded })
const totals = (t: Totals): Totals => ({
  workoutsCount: t.workoutsCount,
  durationSeconds: t.durationSeconds,
  distanceMeters: t.distanceMeters,
  elevationGainMeters: t.elevationGainMeters,
})
const bySport = (m: Record<string, Totals>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, totals(v)]))

for (const c of fixtures.weekOf) eq('weekOf', c.date, { start: c.start, end: c.end }, weekOf(c.date))

for (const c of fixtures.periods) {
  const period = periodOf(c.type, c.anchor)
  eq('period', `${c.type} ${c.anchor}`, { start: c.start, end: c.end }, period.range)
  eq('period', `${c.type} ${c.anchor} previous`, { start: c.previousStart, end: c.previousEnd }, previousPeriod(period).range)
  eq('period', `${c.type} ${c.anchor} previous+next`, period, shiftPeriod(previousPeriod(period), 1))
}

for (const c of fixtures.monthGrid) eq('monthGrid', c.month, c.weekStarts, monthGrid(c.month).map((w) => w.start))

for (const [current, previous, expected] of fixtures.percentChange) {
  eq('percentChange', `${current} vs ${previous}`, expected, percentChange(current, previous))
}

for (const c of fixtures.cases) {
  const workouts = c.workouts.map(toWorkout)
  const zones = c.zones ? heartRateZones(c.zones.maxHeartRate, c.zones.restingHeartRate, null, 0) : null
  const period = periodOf(c.period.type, c.period.anchor)
  const inPeriod = workoutsIn(workouts, period.range, c.timeZone)
  const e = c.expected

  eq(c.name, 'inPeriodIds', e.inPeriodIds, inPeriod.map((w) => w.id))

  const summary = summarize(inPeriod, zones)
  eq(c.name, 'summary', { ...totals(e.summary), bySport: bySport(e.summary.bySport), timeInZonesSec: e.summary.timeInZonesSec, workoutsWithHeartRate: e.summary.workoutsWithHeartRate },
    { ...totals(summary), bySport: bySport(summary.bySport), timeInZonesSec: summary.timeInZonesSec, workoutsWithHeartRate: summary.workoutsWithHeartRate })

  const previous = summarize(workoutsIn(workouts, previousPeriod(period).range, c.timeZone), zones)
  eq(c.name, 'change', e.change, {
    workoutsCount: percentChange(summary.workoutsCount, previous.workoutsCount),
    durationSeconds: percentChange(summary.durationSeconds, previous.durationSeconds),
    distanceMeters: percentChange(summary.distanceMeters, previous.distanceMeters),
    elevationGainMeters: percentChange(summary.elevationGainMeters, previous.elevationGainMeters),
  })

  const buckets = volumeBuckets(workouts, period, c.timeZone)
  eq(c.name, 'buckets.count', e.buckets.count, buckets.length)
  eq(c.name, 'buckets.first', e.buckets.first, buckets[0]?.range)
  eq(c.name, 'buckets.last', e.buckets.last, buckets[buckets.length - 1]?.range)
  const nonEmpty = buckets.map((b, index) => ({ index, b })).filter(({ b }) => Object.keys(b.bySport).length > 0)
  eq(c.name, 'buckets.nonEmpty', e.buckets.nonEmpty.map((b) => ({ index: b.index, start: b.start, end: b.end, bySport: bySport(b.bySport) })),
    nonEmpty.map(({ index, b }) => ({ index, start: b.range.start, end: b.range.end, bySport: bySport(b.bySport) })))

  if (e.cumulative.length > 0) {
    const cumulative = cumulativeVolume(workouts, Number(period.range.start.slice(0, 4)), c.timeZone)
    for (const p of e.cumulative) {
      eq(c.name, `cumulative[${p.dayIndex}]`, [p.durationSeconds, p.distanceMeters], [cumulative.durationSeconds[p.dayIndex], cumulative.distanceMeters[p.dayIndex]])
    }
  }
}

for (const c of fixtures.listGroups) {
  const groups = groupByWeeks(c.workouts.map(toWorkout), c.today, c.timeZone)
  eq(c.name, 'upcomingIds', c.expected.upcomingIds, groups.upcoming.map((w) => w.id))
  eq(c.name, 'undatedIds', c.expected.undatedIds, groups.undated.map((w) => w.id))
  eq(c.name, 'weeks', c.expected.weeks.map((w) => ({ start: w.start, end: w.end, ids: w.ids, totals: totals(w.totals) })),
    groups.weeks.map((w) => ({ start: w.range.start, end: w.range.end, ids: w.workouts.map((x) => x.id), totals: totals(w.totals) })))
}

if (failures.length > 0) {
  console.error(failures.join('\n'))
  console.error(`\n${failures.length} из ${checks} проверок не прошли`)
  process.exit(1)
}
console.log(`diary stats: ${checks} проверок совпали с Android (${fixtures.cases.length + fixtures.listGroups.length} примеров)`)
