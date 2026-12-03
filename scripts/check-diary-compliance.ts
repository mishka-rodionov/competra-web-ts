/**
 * Сверка TypeScript-порта цвета выполнения плана (`src/lib/planCompliance.ts`) с Android на общих тестовых примерах.
 * Ожидаемые значения посчитаны вручную; копия файла — `domain/src/test/resources/diary/compliance-fixtures.json` в
 * competra-android (`ComplianceFixturesTest`). Запуск: `pnpm check:diary-compliance`.
 */
import { readFileSync } from 'node:fs'
import { planProgress, type PlanSession } from '../src/lib/diaryPlan.ts'
import type { StatsWorkout } from '../src/lib/diaryStats.ts'
import { PLAN_COMPLIANCE_DEFAULTS, complianceOf, progressComplianceLevel } from '../src/lib/planCompliance.ts'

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
interface Fixtures {
  thresholds: { greenMin: number; greenMax: number; yellowMin: number; yellowMax: number }
  sessions: {
    name: string
    today: string
    session: {
      plannedDate: string
      workoutType: string
      targetDurationSeconds: number | null
      targetDistanceMeters: number | null
      skipReason: string | null
    }
    linked: {
      status: string
      isDeleted: boolean
      durationSeconds: number | null
      distanceMeters: number | null
    } | null
    expected: { level: string; ratio: number | null; percent: number | null } | null
  }[]
  weeks: {
    name: string
    timeZone: string
    range: { start: string; end: string }
    sessions: PlanSession[]
    workouts: FixtureWorkout[]
    expected: { percent: number | null; level: string | null }
  }[]
}

const fixtures: Fixtures = JSON.parse(
  readFileSync(new URL('./diary-compliance-fixtures.json', import.meta.url), 'utf8'),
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

eq('thresholds', 'пороги', fixtures.thresholds, { ...PLAN_COMPLIANCE_DEFAULTS })

for (const c of fixtures.sessions) {
  const session: PlanSession = {
    id: 1,
    plannedDate: c.session.plannedDate,
    sportType: 'RUNNING',
    workoutType: c.session.workoutType,
    targetDurationSeconds: c.session.targetDurationSeconds,
    targetDistanceMeters: c.session.targetDistanceMeters,
    sortOrder: 0,
    isDeleted: false,
    skipReason: c.session.skipReason,
  }
  const linked = c.linked
    ? toWorkout({
        id: 9,
        sportType: 'RUNNING',
        status: c.linked.status,
        startedAt: null,
        durationSeconds: c.linked.durationSeconds,
        distanceMeters: c.linked.distanceMeters,
        rpe: null,
        plannedSessionId: 1,
        isDeleted: c.linked.isDeleted,
      })
    : null
  const actual = complianceOf(session, linked, c.today)
  if (c.expected == null || actual == null) {
    eq(c.name, 'compliance', c.expected, actual)
    continue
  }
  eq(c.name, 'level', c.expected.level, actual.level)
  eq(c.name, 'percent', c.expected.percent, actual.percent)
  checks++
  const ratioOk =
    c.expected.ratio == null
      ? actual.ratio == null
      : actual.ratio != null && Math.abs(actual.ratio - c.expected.ratio) < 1e-9
  if (!ratioOk) failures.push(`${c.name}: ratio ожидалось ${c.expected.ratio}, получено ${actual.ratio}`)
}

for (const c of fixtures.weeks) {
  const progress = planProgress(c.sessions, c.workouts.map(toWorkout), c.range, c.timeZone)
  eq(c.name, 'percent', c.expected.percent, progress.percent)
  eq(c.name, 'level', c.expected.level, progressComplianceLevel(progress))
}

if (failures.length > 0) {
  console.error(failures.join('\n'))
  console.error(`\n${failures.length} из ${checks} проверок не прошли`)
  process.exit(1)
}
console.log(`diary compliance: ${checks} проверок совпали с Android`)
