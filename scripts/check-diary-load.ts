/**
 * Сверка TypeScript-порта плана и нагрузки (`src/lib/diaryPlan.ts`, `src/lib/trainingLoad.ts`) с Android на
 * общих тестовых примерах. Ожидаемые значения посчитаны вручную; копия файла —
 * `domain/src/test/resources/diary/load-fixtures.json` в competra-android (`LoadFixturesTest`).
 * Запуск: `pnpm check:diary-load`.
 */
import { readFileSync } from 'node:fs'
import {
  periodOf,
  percentChange,
  addDays,
  type DiaryPeriodType,
  type StatsWorkout,
} from '../src/lib/diaryStats.ts'
import {
  linkCandidates,
  planProgress,
  planPromptCandidates,
  plannedSessionStatus,
  type PlanSession,
} from '../src/lib/diaryPlan.ts'
import { loadBuckets, loadIn, sessionRpe, trimp } from '../src/lib/trainingLoad.ts'

interface FixtureWorkout {
  id: number
  sportType: string
  status: string
  startedAt: number | null
  durationSeconds: number | null
  distanceMeters: number | null
  rpe: number | null
  plannedSessionId: number | null
  isDeleted: boolean
}
interface Load {
  sessionRpe: number
  workoutsWithRpe: number
  workoutsCount: number
}
interface Fixtures {
  sessionRpe: { rpe: number | null; durationSeconds: number | null; expected: number | null }[]
  trimp: { timeInZonesSec: number[]; expected: number }[]
  status: {
    plannedDate: string
    today: string
    linked: { status: string; isDeleted: boolean } | null
    expected: string
    /** Причина пропуска (этап 3г). */
    skipReason?: string | null
  }[]
  weeks: {
    name: string
    timeZone: string
    range: { start: string; end: string }
    sessions: PlanSession[]
    workouts: FixtureWorkout[]
    expected: {
      progress: {
        plannedCount: number
        doneCount: number
        plannedDurationSeconds: number
        doneDurationSeconds: number
        percent: number | null
      }
      load: Load
      previousLoad: Load
      loadChangePercent: number | null
    }
  }[]
  candidates: {
    name: string
    timeZone: string
    workout: FixtureWorkout
    sessions: PlanSession[]
    otherWorkouts: FixtureWorkout[]
    expected: { promptIds: number[]; linkIds: number[] }
  }[]
  buckets: {
    name: string
    timeZone: string
    period: { type: DiaryPeriodType; anchor: string }
    sessions: PlanSession[]
    workouts: FixtureWorkout[]
    expected: {
      start: string
      end: string
      sessionRpe: number
      workoutsWithRpe: number
      plannedDurationSeconds: number
      plannedDistanceMeters: number
    }[]
  }[]
}

const fixtures: Fixtures = JSON.parse(
  readFileSync(new URL('./diary-load-fixtures.json', import.meta.url), 'utf8'),
)
const failures: string[] = []
let checks = 0

function eq(name: string, what: string, expected: unknown, actual: unknown) {
  checks++
  const e = JSON.stringify(expected)
  const a = JSON.stringify(actual)
  if (e !== a) failures.push(`${name}: ${what} ожидалось ${e}, получено ${a}`)
}

const toWorkout = (w: FixtureWorkout): StatsWorkout => ({
  ...w,
  scheduledDate: null,
  elevationGainMeters: null,
})
const load = (l: Load): Load => ({
  sessionRpe: l.sessionRpe,
  workoutsWithRpe: l.workoutsWithRpe,
  workoutsCount: l.workoutsCount,
})

for (const c of fixtures.sessionRpe) {
  eq('sessionRpe', `${c.rpe} × ${c.durationSeconds}`, c.expected, sessionRpe(c))
}
for (const c of fixtures.trimp) {
  eq('trimp', JSON.stringify(c.timeInZonesSec), c.expected, trimp(c.timeInZonesSec))
}
for (const c of fixtures.status) {
  const session: PlanSession = {
    id: 1,
    plannedDate: c.plannedDate,
    sportType: 'RUNNING',
    workoutType: 'EASY',
    targetDurationSeconds: null,
    targetDistanceMeters: null,
    sortOrder: 0,
    isDeleted: false,
    skipReason: c.skipReason ?? null,
  }
  const linked = c.linked
    ? toWorkout({
        id: 9,
        sportType: 'RUNNING',
        status: c.linked.status,
        startedAt: null,
        durationSeconds: null,
        distanceMeters: null,
        rpe: null,
        plannedSessionId: 1,
        isDeleted: c.linked.isDeleted,
      })
    : null
  eq('status', JSON.stringify(c), c.expected, plannedSessionStatus(session, linked, c.today))
}
for (const c of fixtures.weeks) {
  const workouts = c.workouts.map(toWorkout)
  const e = c.expected
  // Пропуски с причиной (этап 3г) в общих примерах недель не задаются — сверяем остальные поля.
  const { skippedByReason: _skips, ...progress } = planProgress(c.sessions, workouts, c.range, c.timeZone)
  eq(c.name, 'progress', e.progress, progress)
  const current = loadIn(workouts, c.range, c.timeZone)
  const previous = loadIn(
    workouts,
    { start: addDays(c.range.start, -7), end: addDays(c.range.end, -7) },
    c.timeZone,
  )
  eq(c.name, 'load', load(e.load), load(current))
  eq(c.name, 'previousLoad', load(e.previousLoad), load(previous))
  eq(c.name, 'loadChangePercent', e.loadChangePercent, percentChange(current.sessionRpe, previous.sessionRpe))
}
for (const c of fixtures.candidates) {
  const workout = toWorkout(c.workout)
  const all = [workout, ...c.otherWorkouts.map(toWorkout)]
  eq(
    c.name,
    'promptIds',
    c.expected.promptIds,
    planPromptCandidates(workout, c.sessions, all, c.timeZone).map((s) => s.id),
  )
  eq(
    c.name,
    'linkIds',
    c.expected.linkIds,
    linkCandidates(workout, c.sessions, all, c.timeZone).map((s) => s.id),
  )
}
for (const c of fixtures.buckets) {
  const buckets = loadBuckets(
    c.workouts.map(toWorkout),
    c.sessions,
    periodOf(c.period.type, c.period.anchor),
    c.timeZone,
  )
  eq(
    c.name,
    'buckets',
    c.expected,
    buckets.map((b) => ({
      start: b.range.start,
      end: b.range.end,
      sessionRpe: b.load.sessionRpe,
      workoutsWithRpe: b.load.workoutsWithRpe,
      plannedDurationSeconds: b.plannedDurationSeconds,
      plannedDistanceMeters: b.plannedDistanceMeters,
    })),
  )
}

if (failures.length > 0) {
  console.error(failures.join('\n'))
  console.error(`\n${failures.length} из ${checks} проверок не прошли`)
  process.exit(1)
}
console.log(`diary load: ${checks} проверок совпали с Android`)
