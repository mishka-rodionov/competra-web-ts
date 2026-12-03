/**
 * Сверка TypeScript-порта ручных зон и сравнения с целью блока (`src/lib/diaryZones.ts`) с Android на общих тестовых
 * примерах. Ожидаемые значения посчитаны вручную; копия файла — `domain/src/test/resources/diary/zones-fixtures.json` в
 * competra-android (`ZonesFixturesTest`). Запуск: `pnpm check:diary-zones`.
 */
import { readFileSync } from 'node:fs'
import type { HeartRateZones } from '../src/lib/heartRate.ts'
import {
  MANUAL_ZONE_DEFAULTS,
  ZONE_TARGET_DEFAULTS,
  bandPercents,
  compareWithTarget,
  coveredWorkouts,
  decodeManualZones,
  encodeManualZones,
  isHardAboveTargetTwoWeeks,
  isInsufficient,
  manualZonePresetForType,
  manualZonePresetMinutes,
  targetBands,
  validateManualZones,
  zoneTimeOf,
  zoneTimeTotals,
  type ManualZonePreset,
  type ZoneWorkout,
} from '../src/lib/diaryZones.ts'

interface FixtureWorkout {
  status: string
  isDeleted: boolean
  startedAt: number
  durationSeconds: number | null
  hrEncoded: string | null
  manualZoneSeconds: number[] | null
}
interface Fixtures {
  defaults: Record<string, number>
  zoneBounds: number[]
  presets: { name: string; preset: string; durationSeconds: number | null; expectedMinutes: number[] | null }[]
  presetForType: { type: string | null; preset: string | null }[]
  validation: { name: string; seconds: number[]; durationSeconds: number | null; expectedError: string | null }[]
  codec: { json: string | null; expected: number[] | null }[]
  workoutZoneTime: {
    name: string
    zones: boolean
    workout: FixtureWorkout
    expected: { source: string; secondsByZone: number[] } | null
  }[]
  totals: {
    name: string
    zones: boolean
    workouts: FixtureWorkout[]
    expected: {
      secondsByZone: number[]
      workoutsCount: number
      byHeartRate: number
      manual: number
      durationSeconds: number
      coveredDurationSeconds: number
    }
  }[]
  targetBands: { name: string; share: number[] | null; expected: number[] | null }[]
  bandPercents: { secondsByZone: number[]; expected: number[] | null }[]
  comparisons: {
    name: string
    targetZoneShare: number[] | null
    zones: boolean
    workouts: FixtureWorkout[]
    expected: {
      targetBands: number[]
      insufficient: boolean
      bands: { band: string; target: number; fact: number; deviation: number; level: string }[]
      coveredWorkouts?: number | null
      workoutsCount?: number | null
    } | null
  }[]
  hint: { name: string; targetZoneShare: number[] | null; previous: FixtureWorkout[]; current: FixtureWorkout[]; expected: boolean }[]
}

const fixtures: Fixtures = JSON.parse(readFileSync(new URL('./diary-zones-fixtures.json', import.meta.url), 'utf8'))
const failures: string[] = []
let checks = 0

function eq(name: string, what: string, expected: unknown, actual: unknown) {
  checks++
  const e = JSON.stringify(expected)
  const a = JSON.stringify(actual)
  if (e !== a) failures.push(`${name}: ${what} ожидалось ${e}, получено ${a}`)
}

const zones: HeartRateZones = { maxHeartRate: 200, restingHeartRate: null, isMaxEstimated: false, bounds: fixtures.zoneBounds }
const zonesOrNull = (enabled: boolean) => (enabled ? zones : null)

let nextId = 1
const toWorkout = (w: FixtureWorkout): ZoneWorkout => ({
  id: nextId++,
  sportType: 'RUNNING',
  status: w.status,
  isDeleted: w.isDeleted,
  scheduledDate: null,
  startedAt: w.startedAt,
  durationSeconds: w.durationSeconds,
  distanceMeters: null,
  elevationGainMeters: null,
  heartRateEncoded: w.hrEncoded,
  manualZoneSeconds: w.manualZoneSeconds,
})

eq('defaults', 'пороги', fixtures.defaults, {
  durationToleranceSeconds: MANUAL_ZONE_DEFAULTS.durationToleranceSeconds,
  tempoZ2Percent: MANUAL_ZONE_DEFAULTS.tempoZ2Percent,
  intervalsZ1Percent: MANUAL_ZONE_DEFAULTS.intervalsZ1Percent,
  intervalsZ2Percent: MANUAL_ZONE_DEFAULTS.intervalsZ2Percent,
  greenMaxDeviation: ZONE_TARGET_DEFAULTS.greenMaxDeviation,
  yellowMaxDeviation: ZONE_TARGET_DEFAULTS.yellowMaxDeviation,
  minCoveragePercent: ZONE_TARGET_DEFAULTS.minCoveragePercent,
  hintHardExcess: ZONE_TARGET_DEFAULTS.hintHardExcess,
})

for (const c of fixtures.presets) {
  eq(c.name, 'минуты', c.expectedMinutes, manualZonePresetMinutes(c.preset as ManualZonePreset, c.durationSeconds))
}
for (const c of fixtures.presetForType) eq(`тип ${c.type}`, 'заготовка', c.preset, manualZonePresetForType(c.type))
for (const c of fixtures.validation) eq(c.name, 'ошибка', c.expectedError, validateManualZones(c.seconds, c.durationSeconds))
for (const c of fixtures.codec) {
  eq(`json ${c.json}`, 'разбор', c.expected, decodeManualZones(c.json))
  if (c.expected) eq(`json ${c.json}`, 'туда-обратно', c.expected, decodeManualZones(encodeManualZones(c.expected)))
}

for (const c of fixtures.workoutZoneTime) {
  const actual = zoneTimeOf(toWorkout(c.workout), zonesOrNull(c.zones))
  eq(c.name, 'время в зонах', c.expected, actual && { source: actual.source, secondsByZone: actual.secondsByZone })
}

for (const c of fixtures.totals) {
  const t = zoneTimeTotals(c.workouts.map(toWorkout), zonesOrNull(c.zones))
  eq(c.name, 'итог', c.expected, {
    secondsByZone: t.secondsByZone,
    workoutsCount: t.workoutsCount,
    byHeartRate: t.byHeartRate,
    manual: t.manual,
    durationSeconds: t.durationSeconds,
    coveredDurationSeconds: t.coveredDurationSeconds,
  })
}

for (const c of fixtures.targetBands) eq(c.name, 'цель в полосах', c.expected, targetBands(c.share))
for (const c of fixtures.bandPercents) eq(JSON.stringify(c.secondsByZone), 'проценты полос', c.expected, bandPercents(c.secondsByZone))

for (const c of fixtures.comparisons) {
  const actual = compareWithTarget(zoneTimeTotals(c.workouts.map(toWorkout), zonesOrNull(c.zones)), c.targetZoneShare)
  const e = c.expected
  if (e == null || actual == null) {
    eq(c.name, 'сравнение', e, actual)
    continue
  }
  eq(c.name, 'цель', e.targetBands, actual.targetBands)
  eq(c.name, 'мало данных', e.insufficient, isInsufficient(actual))
  eq(
    c.name,
    'полосы',
    e.bands,
    actual.bands.map((b) => ({ band: b.band, target: b.targetPercent, fact: b.factPercent, deviation: b.deviation, level: b.level })),
  )
  if (e.coveredWorkouts != null) eq(c.name, 'покрыто тренировок', e.coveredWorkouts, coveredWorkouts(actual.totals))
  if (e.workoutsCount != null) eq(c.name, 'тренировок', e.workoutsCount, actual.totals.workoutsCount)
}

for (const c of fixtures.hint) {
  const week = (list: FixtureWorkout[]) => compareWithTarget(zoneTimeTotals(list.map(toWorkout), zones), c.targetZoneShare)
  eq(c.name, 'подсказка', c.expected, isHardAboveTargetTwoWeeks(week(c.previous), week(c.current)))
}

if (failures.length > 0) {
  console.error(failures.join('\n'))
  console.error(`\n${failures.length} из ${checks} проверок не прошли`)
  process.exit(1)
}
console.log(`diary zones: ${checks} проверок совпали с Android`)
