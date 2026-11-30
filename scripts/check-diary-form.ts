/**
 * Сверка TypeScript-порта формы (`src/lib/trainingForm.ts`) с Android на общих примерах (этап 3б): ручной пример
 * на 60 дней, начало истории, подстановка RPE и калибровка, зоны свежести, прогноз к старту. Копия файла —
 * `domain/src/test/resources/diary/form-fixtures.json` в competra-android (`FormFixturesTest`).
 * Запуск: `pnpm check:diary-form`.
 */
import { readFileSync } from 'node:fs'
import {
  dailyLoads,
  defaultRpe,
  estimateRpe,
  forecast,
  formSeries,
  freshnessRatio,
  freshnessZone,
  nextRace,
  roundHalfUp,
  rpeCalibration,
  type FormDay,
  type FormPlanSession,
} from '../src/lib/trainingForm.ts'
import type { StatsWorkout } from '../src/lib/diaryStats.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
const fixtures: any = JSON.parse(readFileSync(new URL('./diary-form-fixtures.json', import.meta.url), 'utf8'))

let failures = 0
function check(name: string, ok: boolean, details = ''): void {
  if (!ok) {
    failures++
    console.error(`✗ ${name} ${details}`)
  }
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.005

/** Местное время «YYYY-MM-DDTHH:mm» в поясе → Unix ms. */
function zonedMs(local: string, timeZone: string): number {
  const guess = Date.parse(`${local}:00Z`)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(guess))
  const get = (t: string) => parts.find((p) => p.type === t)!.value
  const asLocal = Date.parse(`${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:00Z`)
  return guess - (asLocal - guess)
}

function workouts(list: any[], timeZone: string): StatsWorkout[] {
  return list.map((w, i) => ({
    id: i + 1,
    sportType: 'RUNNING',
    status: w.status ?? 'COMPLETED',
    scheduledDate: null,
    startedAt: zonedMs(w.startedAt, timeZone),
    durationSeconds: w.durationSeconds,
    distanceMeters: null,
    elevationGainMeters: null,
    rpe: w.rpe,
    workoutType: w.workoutType ?? null,
    isDeleted: w.isDeleted ?? false,
  }))
}

function checkDay(name: string, expected: any, actual: FormDay | undefined): void {
  if (!actual) return check(name, false, `нет дня ${expected.date}`)
  for (const key of ['load', 'ctl', 'atl', 'tsb'] as const) {
    check(`${name} ${expected.date} ${key}`, near(expected[key], actual[key]), `${expected[key]} ≠ ${actual[key]}`)
  }
}

for (const [type, value] of Object.entries(fixtures.defaultRpe)) {
  check(`defaultRpe ${type}`, defaultRpe(type === 'NONE' ? null : type) === value)
}

for (const c of fixtures.series) {
  const ws = workouts(c.workouts, c.timeZone)
  const loads = dailyLoads(ws, rpeCalibration(ws), c.timeZone)
  const series = formSeries(loads, c.from, c.to)
  const e = c.expected
  check(`${c.name} firstDay`, loads.firstDay === e.firstDay, `${loads.firstDay}`)
  if (e.workoutsCount != null) check(`${c.name} count`, loads.workoutsCount === e.workoutsCount)
  if (e.workoutsWithRpe != null) check(`${c.name} withRpe`, loads.workoutsWithRpe === e.workoutsWithRpe)
  if (e.daysCount != null) {
    check(`${c.name} days`, series.length === e.daysCount, `${series.length}`)
    for (const d of e.days) checkDay(c.name, d, series.find((s) => s.date === d.date))
  } else {
    check(`${c.name} days`, series.length === e.days.length, `${series.length}`)
    e.days.forEach((d: any, i: number) => checkDay(c.name, d, series[i]))
  }
}

{
  const base = fixtures.series[0]
  const ws = workouts(base.workouts, base.timeZone)
  const loads = dailyLoads(ws, rpeCalibration(ws), base.timeZone)
  const w = fixtures.manualWindow
  const series = formSeries(loads, w.from, w.to)
  check('window size', series.length === w.expected.daysCount)
  checkDay('window', w.expected.first, series[0])

  const c = fixtures.forecast
  const calibration = rpeCalibration(ws)
  const full = formSeries(loads, base.from, base.to)
  const fc = forecast(full, c.plan as FormPlanSession[], c.until, calibration)
  check('forecast size', fc.length === c.expected.daysCount, `${fc.length}`)
  check('forecast flag', fc.every((d) => d.isForecast))
  for (const d of c.expected.days) checkDay('forecast', d, fc.find((x) => x.date === d.date))
  const race = fc.find((d) => d.date === c.expected.raceDay.date)!
  check('race tsb', near(race.tsb, c.expected.raceDay.tsb))
  check('race zone', freshnessZone(race) === c.expected.raceDay.zone)
  check('race ratio', roundHalfUp(freshnessRatio(race)!) === c.expected.raceDay.ratioPercent)
}

{
  const c = fixtures.calibration
  const ws = workouts(c.workouts, c.timeZone)
  const calibration = rpeCalibration(ws)
  check('medians', JSON.stringify(Object.fromEntries(calibration)) === JSON.stringify(c.expected.medians))
  for (const [type, value] of Object.entries(c.expected.estimates)) {
    check(`estimate ${type}`, estimateRpe(type === 'NONE' ? null : type, calibration) === value)
  }
  const loads = dailyLoads(ws, calibration, c.timeZone)
  check('calibration count', loads.workoutsCount === c.expected.workoutsCount)
  check('calibration withRpe', loads.workoutsWithRpe === c.expected.workoutsWithRpe)
  for (const [day, value] of Object.entries(c.expected.loads)) {
    check(`load ${day}`, near(loads.loads.get(day) ?? -1, value as number))
  }
  const below = fixtures.calibrationBelowThreshold
  const bws = workouts(below.workouts, c.timeZone)
  const bcal = rpeCalibration(bws)
  check('below threshold', bcal.size === 0)
  check('below load', near(dailyLoads(bws, bcal, c.timeZone).loads.get('2026-08-20') ?? -1, below.expected.load))
}

for (const z of fixtures.zones) {
  const day = { ctl: z.ctl, tsb: z.tsb }
  check(`zone ${z.ctl}/${z.tsb}`, freshnessZone(day) === z.expected, `${freshnessZone(day)}`)
  if (z.ratioPercent != null) check(`ratio ${z.ctl}/${z.tsb}`, roundHalfUp(freshnessRatio(day)!) === z.ratioPercent)
}

{
  const c = fixtures.nextRace
  check('next race A', nextRace(c.plan, c.today)?.plannedDate === c.expected)
  check('next race without A', nextRace(c.withoutA.plan, c.today)?.plannedDate === c.withoutA.expected)
}

if (failures > 0) {
  console.error(`Форма: ${failures} расхождений с Android`)
  process.exit(1)
}
console.log('Форма: все примеры совпадают с Android')
