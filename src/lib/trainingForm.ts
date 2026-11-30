/**
 * Форма спортсмена — порт `domain/diary/form/TrainingForm.kt` из competra-android (спека
 * `training-plan-stages-3-4.md`, раздел 4): фитнес (CTL), усталость (ATL) и свежесть (TSB) по дневной нагрузке
 * sRPE. Считается в браузере и не хранится. Общие примеры — `scripts/diary-form-fixtures.json`, проверка —
 * `pnpm check:diary-form`. Меняется вместе с Android.
 */
import { addDays, isCountedInStats, workoutLocalDate, type LocalDate, type StatsWorkout } from './diaryStats.ts'

export const CTL_DAYS = 42
export const ATL_DAYS = 7
/** Пока история короче — «Форма уточняется: мало истории». */
export const FORM_SETTLING_DAYS = 42
/** Зона свежести не показывается, пока фитнес ниже. */
export const MIN_CTL_FOR_ZONE = 50
/** Личная калибровка — от стольких тренировок одного типа с RPE. */
export const CALIBRATION_MIN_WORKOUTS = 10

/** Плановая для прогноза (подходит `PlannedSession` из API и пример из фикстуры). */
export interface FormPlanSession {
  plannedDate: LocalDate
  workoutType: string
  targetDurationSeconds: number | null
  targetIntensityType?: string | null
  targetIntensityValue?: number | null
  racePriority?: string | null
  sortOrder?: number
  isDeleted?: boolean
}

export interface FormDay {
  date: LocalDate
  load: number
  ctl: number
  atl: number
  /** Свежесть утром дня — по вчерашним CTL и ATL. */
  tsb: number
  isForecast: boolean
}

export interface DailyLoads {
  loads: Map<LocalDate, number>
  workoutsCount: number
  /** Из них с оценкой спортсмена. */
  workoutsWithRpe: number
  firstDay: LocalDate | null
}

/** Медианы RPE спортсмена по типу (≥ 10 оценок); «не указан» — вместе с OTHER. */
export type RpeCalibration = Map<string, number>

export type FreshnessZone = 'HIGH_FATIGUE' | 'BUILDING' | 'MAINTAINING' | 'FRESH' | 'DETRAINING'

const DEFAULT_RPE: Record<string, number> = {
  EASY: 3,
  RECOVERY: 3,
  LONG: 4,
  TECHNIQUE: 4,
  STRENGTH: 5,
  TEMPO: 6,
  INTERVALS: 7,
  RACE: 8,
  OTHER: 4,
}
const ZONE_RPE = [2, 3, 5, 7, 9]

export function decay(days: number): number {
  return 1 - Math.exp(-1 / days)
}

/** Оценочный RPE по типу тренировки (раздел 4.3); незнакомый и «не указан» — 4. */
export function defaultRpe(type: string | null | undefined): number {
  return (type != null ? DEFAULT_RPE[type] : undefined) ?? 4
}

/** RPE тренировки без оценки: медиана спортсмена или оценка по типу. */
export function estimateRpe(type: string | null | undefined, calibration: RpeCalibration): number {
  return calibration.get(type && DEFAULT_RPE[type] != null ? type : 'OTHER') ?? defaultRpe(type)
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

export function rpeCalibration(workouts: StatsWorkout[]): RpeCalibration {
  const byType = new Map<string, number[]>()
  for (const w of workouts) {
    if (!isCountedInStats(w) || w.rpe == null || w.rpe < 1 || w.rpe > 10) continue
    const type = w.workoutType && DEFAULT_RPE[w.workoutType] != null ? w.workoutType : 'OTHER'
    byType.set(type, [...(byType.get(type) ?? []), w.rpe])
  }
  const result: RpeCalibration = new Map()
  for (const [type, values] of byType) if (values.length >= CALIBRATION_MIN_WORKOUTS) result.set(type, median(values))
  return result
}

/** Нагрузка по дням (день — локальная дата `startedAt` в [timeZone]); без длительности — не считается. */
export function dailyLoads(workouts: StatsWorkout[], calibration: RpeCalibration, timeZone?: string): DailyLoads {
  const loads = new Map<LocalDate, number>()
  let count = 0
  let withRpe = 0
  for (const w of workouts) {
    if (!isCountedInStats(w)) continue
    const seconds = w.durationSeconds
    if (seconds == null || seconds <= 0) continue
    const day = workoutLocalDate(w, timeZone)
    if (day == null) continue
    const own = w.rpe != null && w.rpe >= 1 && w.rpe <= 10 ? w.rpe : null
    const rpe = own ?? estimateRpe(w.workoutType, calibration)
    loads.set(day, (loads.get(day) ?? 0) + (rpe * seconds) / 60)
    count++
    if (own != null) withRpe++
  }
  const days = [...loads.keys()].sort()
  return { loads, workoutsCount: count, workoutsWithRpe: withRpe, firstDay: days[0] ?? null }
}

function step(
  from: LocalDate,
  to: LocalDate,
  ctl: number,
  atl: number,
  isForecast: boolean,
  loadOf: (d: LocalDate) => number,
): FormDay[] {
  const kCtl = decay(CTL_DAYS)
  const kAtl = decay(ATL_DAYS)
  const out: FormDay[] = []
  let prevCtl = ctl
  let prevAtl = atl
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const load = loadOf(date)
    const newCtl = prevCtl + (load - prevCtl) * kCtl
    const newAtl = prevAtl + (load - prevAtl) * kAtl
    out.push({ date, load, ctl: newCtl, atl: newAtl, tsb: prevCtl - prevAtl, isForecast })
    prevCtl = newCtl
    prevAtl = newAtl
  }
  return out
}

/** Ряд формы на [from]…[to]; расчёт — от первого дня с тренировкой с нулевыми CTL и ATL. */
export function formSeries(loads: DailyLoads, from: LocalDate, to: LocalDate): FormDay[] {
  if (loads.firstDay == null || to < loads.firstDay) return []
  return step(loads.firstDay, to, 0, 0, false, (d) => loads.loads.get(d) ?? 0).filter((d) => d.date >= from)
}

/** Целевой RPE плановой: RPE как есть, зона Z1..Z5 → 2, 3, 5, 7, 9, иначе оценка по типу. */
export function targetRpe(s: FormPlanSession, calibration: RpeCalibration): number {
  const v = s.targetIntensityValue
  if (s.targetIntensityType === 'RPE' && v != null) return v
  if (s.targetIntensityType === 'HEART_RATE_ZONE' && v != null && v >= 1 && v <= 5) return ZONE_RPE[v - 1]
  return estimateRpe(s.workoutType, calibration)
}

export function plannedLoad(s: FormPlanSession, calibration: RpeCalibration): number {
  return ((s.targetDurationSeconds ?? 0) / 60) * targetRpe(s, calibration)
}

/** Прогноз от дня после конца [series] до [until] включительно по плановым. */
export function forecast(
  series: FormDay[],
  plan: FormPlanSession[],
  until: LocalDate,
  calibration: RpeCalibration,
): FormDay[] {
  const last = series[series.length - 1]
  if (!last) return []
  const active = plan.filter((p) => !p.isDeleted)
  return step(addDays(last.date, 1), until, last.ctl, last.atl, true, (d) =>
    active.filter((p) => p.plannedDate === d).reduce((sum, p) => sum + plannedLoad(p, calibration), 0),
  )
}

/** Свежесть долей от фитнеса, %; null при нулевом фитнесе. */
export function freshnessRatio(day: Pick<FormDay, 'ctl' | 'tsb'>): number | null {
  return day.ctl > 0 ? (day.tsb / day.ctl) * 100 : null
}

/** Зона свежести; null — фитнес ниже 50. Границы как на Android. */
export function freshnessZone(day: Pick<FormDay, 'ctl' | 'tsb'>): FreshnessZone | null {
  if (day.ctl < MIN_CTL_FOR_ZONE) return null
  const r = freshnessRatio(day)
  if (r == null) return null
  if (r < -30) return 'HIGH_FATIGUE'
  if (r < -10) return 'BUILDING'
  if (r <= 10) return 'MAINTAINING'
  if (r <= 25) return 'FRESH'
  return 'DETRAINING'
}

/** Округление половины вверх (как `Math.round` и Android `roundHalfUp`). */
export function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5)
}

/** История короче 42 дней на [today]. */
export function isSettling(loads: DailyLoads, today: LocalDate): boolean {
  if (loads.firstDay == null) return true
  return (Date.parse(today) - Date.parse(loads.firstDay)) / 86_400_000 < FORM_SETTLING_DAYS
}

/** Ближайший старт после [today]: сначала с приоритетом A, иначе любой. */
export function nextRace<P extends FormPlanSession>(plan: P[], today: LocalDate): P | null {
  const races = plan
    .filter((p) => !p.isDeleted && p.workoutType === 'RACE' && p.plannedDate > today)
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
  return races.find((p) => p.racePriority === 'A') ?? races[0] ?? null
}

/** Форма на сегодня и ряд за [days] дней. */
export function formSnapshot(workouts: StatsWorkout[], today: LocalDate, days: number, timeZone?: string) {
  const calibration = rpeCalibration(workouts)
  const loads = dailyLoads(workouts, calibration, timeZone)
  const series = formSeries(loads, addDays(today, -(days - 1)), today)
  const last = series[series.length - 1]
  return { series, today: last && last.date === today ? last : null, loads, calibration }
}
