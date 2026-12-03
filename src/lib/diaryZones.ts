/**
 * Интенсивность без пульсометра и сравнение с целью блока (спека `training-plan-stages-3-4.md`, этап 4е, раздел 13.3) —
 * порт `domain/diary/zones/` из competra-android (`ManualZones.kt`, `ZoneTime.kt`, `IntensityBands.kt`). Общие тестовые
 * примеры — `scripts/diary-zones-fixtures.json` (копия `domain/src/test/resources/diary/zones-fixtures.json`), проверка —
 * `pnpm check:diary-zones`.
 *
 * Ручные зоны — пять целых секунд Z1..Z5 (`workouts.manualZoneSeconds`). Пульс главнее: у тренировки с пульсом ручные
 * зоны хранятся, но не учитываются.
 */
import { isCountedInStats, workoutsIn, type LocalDate, type LocalDateRange, type StatsWorkout } from './diaryStats.ts'
import { HeartRateCodec, timeInZonesSec, ZONE_COUNT, type HeartRateZones } from './heartRate.ts'
import type { PlanComplianceLevel } from './planCompliance.ts'

// ====== Ручные зоны ======

/** Пороги и доли ручных зон — в одном месте. */
export const MANUAL_ZONE_DEFAULTS = {
  /** Сумма по зонам может превышать длительность не больше чем на столько секунд (округление минут). */
  durationToleranceSeconds: 60,
  /** «Темповая»: доля Z2, %; остальное — Z3. */
  tempoZ2Percent: 30,
  /** «Интервалы»: разминка и заминка — Z1 и Z2 по столько процентов; остальное — Z4. */
  intervalsZ1Percent: 15,
  intervalsZ2Percent: 15,
} as const

export const MANUAL_ZONES_SUM_ERROR = 'Сумма по зонам больше длительности тренировки'
export const MANUAL_ZONES_NEGATIVE_ERROR = 'Время в зоне не может быть отрицательным'

/** Ручные зоны: ровно пять значений ≥ 0, не все нули; иначе — `null` («не введены»). */
export function manualZonesOf(seconds: number[] | null | undefined): number[] | null {
  if (!seconds || seconds.length !== ZONE_COUNT) return null
  if (!seconds.every((s) => Number.isInteger(s) && s >= 0) || !seconds.some((s) => s > 0)) return null
  return seconds
}

/** JSON как в колонке Room / eSport: `[0,1800,600,0,0]`; неподходящее значение — `null`. */
export function encodeManualZones(seconds: number[] | null | undefined): string | null {
  const valid = manualZonesOf(seconds)
  return valid ? `[${valid.join(',')}]` : null
}

/** Разбор JSON; битое значение — `null`. */
export function decodeManualZones(json: string | null | undefined): number[] | null {
  if (json == null) return null
  let s = json.trim()
  if (s.startsWith('[')) s = s.slice(1)
  if (s.endsWith(']')) s = s.slice(0, -1)
  const values: number[] = []
  for (const part of s.split(',')) {
    const t = part.trim()
    if (!/^[+-]?\d+$/.test(t)) return null
    values.push(parseInt(t, 10))
  }
  return manualZonesOf(values)
}

/**
 * Проверка ручных зон (пять секунд Z1..Z5) против длительности: каждое ≥ 0, сумма не больше длительности + 1 мин.
 * Длительности нет — сумма не проверяется. Возвращает текст ошибки или `null`.
 */
export function validateManualZones(seconds: number[], durationSeconds: number | null | undefined): string | null {
  if (seconds.some((s) => s < 0)) return MANUAL_ZONES_NEGATIVE_ERROR
  if (durationSeconds == null || durationSeconds <= 0) return null
  const sum = seconds.reduce((a, b) => a + b, 0)
  return sum > durationSeconds + MANUAL_ZONE_DEFAULTS.durationToleranceSeconds ? MANUAL_ZONES_SUM_ERROR : null
}

/** Быстрые заготовки ручных зон (только заполняют поля). */
export type ManualZonePreset = 'EASY' | 'LONG' | 'RECOVERY' | 'TEMPO' | 'INTERVALS'

export const MANUAL_ZONE_PRESETS: ManualZonePreset[] = ['EASY', 'LONG', 'RECOVERY', 'TEMPO', 'INTERVALS']

export const MANUAL_ZONE_PRESET_LABELS: Record<ManualZonePreset, string> = {
  EASY: 'Лёгкая',
  LONG: 'Длительная',
  RECOVERY: 'Восстановление',
  TEMPO: 'Темповая',
  INTERVALS: 'Интервалы',
}

/** Заготовка для типа тренировки; у техники, силовой, старта, «другое» и без типа — `null`. */
export function manualZonePresetForType(type: string | null | undefined): ManualZonePreset | null {
  return type != null && (MANUAL_ZONE_PRESETS as string[]).includes(type) ? (type as ManualZonePreset) : null
}

/**
 * Минуты Z1..Z5 заготовки для длительности: всего минут — длительность, округлённая до минуты половиной вверх; доли
 * округляются так же, остаток — в основную зону. Длительности нет — `null`.
 */
export function manualZonePresetMinutes(preset: ManualZonePreset, durationSeconds: number | null | undefined): number[] | null {
  if (durationSeconds == null || durationSeconds <= 0) return null
  const total = Math.floor((durationSeconds + 30) / 60)
  if (total <= 0) return null
  const share = (percent: number) => Math.floor((total * percent + 50) / 100)
  switch (preset) {
    case 'EASY':
    case 'LONG':
      return [0, total, 0, 0, 0]
    case 'RECOVERY':
      return [total, 0, 0, 0, 0]
    case 'TEMPO': {
      const z2 = share(MANUAL_ZONE_DEFAULTS.tempoZ2Percent)
      return [0, z2, total - z2, 0, 0]
    }
    case 'INTERVALS': {
      const z1 = share(MANUAL_ZONE_DEFAULTS.intervalsZ1Percent)
      const z2 = share(MANUAL_ZONE_DEFAULTS.intervalsZ2Percent)
      return [z1, z2, 0, total - z1 - z2, 0]
    }
  }
}

// ====== Время в зонах ======

/** Поля тренировки для расчёта зон (`manualZoneSeconds` — в `StatsWorkout`). */
export type ZoneWorkout = StatsWorkout

export type ZoneTimeSource = 'HEART_RATE' | 'MANUAL'

/** Время в зонах тренировки: шесть значений (индекс 0 — ниже Z1, у ручных 0). */
export interface WorkoutZoneTime {
  secondsByZone: number[]
  source: ZoneTimeSource
}

/**
 * Время в зонах тренировки. Есть пульс — по пульсу и зонам профиля (зон нет — `null`, ручные не берутся). Пульса нет —
 * ручные зоны, если введены.
 */
export function zoneTimeOf(w: ZoneWorkout, zones: HeartRateZones | null): WorkoutZoneTime | null {
  const samples = w.startedAt != null ? HeartRateCodec.decode(w.startedAt, w.heartRateEncoded) : []
  if (samples.length > 0) {
    return zones ? { secondsByZone: timeInZonesSec(samples, zones), source: 'HEART_RATE' } : null
  }
  const manual = manualZonesOf(w.manualZoneSeconds)
  return manual ? { secondsByZone: [0, ...manual], source: 'MANUAL' } : null
}

/** Время в зонах за период: сумма, покрытие по тренировкам и по длительности. */
export interface ZoneTimeTotals {
  secondsByZone: number[]
  /** Выполненных тренировок периода. */
  workoutsCount: number
  byHeartRate: number
  manual: number
  /** Длительность всех тренировок периода, с. */
  durationSeconds: number
  /** Длительность тренировок с данными по зонам, с. */
  coveredDurationSeconds: number
}

/** Время в зонах по выполненным тренировкам. */
export function zoneTimeTotals(workouts: ZoneWorkout[], zones: HeartRateZones | null): ZoneTimeTotals {
  const counted = workouts.filter(isCountedInStats)
  const sum = new Array<number>(ZONE_COUNT + 1).fill(0)
  let byHeartRate = 0
  let manual = 0
  let covered = 0
  for (const w of counted) {
    const time = zoneTimeOf(w, zones)
    if (!time) continue
    time.secondsByZone.forEach((sec, i) => (sum[i] += sec))
    if (time.source === 'HEART_RATE') byHeartRate++
    else manual++
    covered += w.durationSeconds ?? 0
  }
  return {
    secondsByZone: sum,
    workoutsCount: counted.length,
    byHeartRate,
    manual,
    durationSeconds: counted.reduce((acc, w) => acc + (w.durationSeconds ?? 0), 0),
    coveredDurationSeconds: covered,
  }
}

export function coveredWorkouts(t: ZoneTimeTotals): number {
  return t.byHeartRate + t.manual
}

/** «тренировки» / «тренировок» после «из N». */
export function trainingsWord(count: number): string {
  return count % 10 === 1 && count % 100 !== 11 ? 'тренировки' : 'тренировок'
}

/**
 * Покрытие: «по 7 из 9 тренировок: 5 по пульсу, 2 вручную»; только пульс — «по 5 из 9 тренировок с пульсом», только
 * вручную — «по 2 из 9 тренировок вручную».
 */
export function zoneCoverageText(workoutsCount: number, byHeartRate: number, manual: number): string {
  const base = `по ${byHeartRate + manual} из ${workoutsCount} ${trainingsWord(workoutsCount)}`
  if (byHeartRate > 0 && manual > 0) return `${base}: ${byHeartRate} по пульсу, ${manual} вручную`
  return manual > 0 ? `${base} вручную` : `${base} с пульсом`
}

// ====== Полосы и цель блока ======

/** Пороги сравнения с целью блока — в одном месте. */
export const ZONE_TARGET_DEFAULTS = {
  /** Отклонение ≤ стольких п. п. — зелёный. */
  greenMaxDeviation: 5,
  /** ≤ стольких — жёлтый, больше — оранжевый. */
  yellowMaxDeviation: 10,
  /** Сравнение — только если зоны есть у тренировок с такой долей времени периода, %. */
  minCoveragePercent: 50,
  /** Подсказка 4г: тяжёлая полоса выше цели больше чем на столько п. п. */
  hintHardExcess: 10,
} as const

export type IntensityBand = 'EASY' | 'MODERATE' | 'HARD'

export const INTENSITY_BANDS: IntensityBand[] = ['EASY', 'MODERATE', 'HARD']

export const INTENSITY_BAND_LABELS: Record<IntensityBand, string> = {
  EASY: 'Лёгкая',
  MODERATE: 'Средняя',
  HARD: 'Тяжёлая',
}

export const INTENSITY_BAND_ZONES: Record<IntensityBand, string> = {
  EASY: 'Z1–Z2',
  MODERATE: 'Z3',
  HARD: 'Z4–Z5',
}

/** Три полосы из шести значений времени: лёгкая = Z1 + Z2, средняя = Z3, тяжёлая = Z4 + Z5. */
export function bandSeconds(secondsByZone: number[]): number[] {
  const z = (i: number) => secondsByZone[i] ?? 0
  return [z(1) + z(2), z(3), z(4) + z(5)]
}

/** Цель блока (пять долей) в полосах: «80/20» → 80 / 5 / 15; не пять долей — `null`. */
export function targetBands(share: number[] | null | undefined): number[] | null {
  if (!share || share.length !== ZONE_COUNT) return null
  return [share[0] + share[1], share[2], share[3] + share[4]]
}

/** Доли полос, %, каждая округлена половиной вверх; времени в Z1..Z5 нет — `null`. */
export function bandPercents(secondsByZone: number[]): number[] | null {
  const bands = bandSeconds(secondsByZone)
  const total = bands.reduce((a, b) => a + b, 0)
  if (total <= 0) return null
  return bands.map((b) => Math.round((b * 100) / total))
}

/** Уровень отклонения полосы: ≤ 5 п. п. — зелёный, ≤ 10 — жёлтый, больше — оранжевый. */
export function bandDeviationLevel(deviation: number): PlanComplianceLevel {
  if (deviation <= ZONE_TARGET_DEFAULTS.greenMaxDeviation) return 'GREEN'
  if (deviation <= ZONE_TARGET_DEFAULTS.yellowMaxDeviation) return 'YELLOW'
  return 'ORANGE'
}

export interface BandComparison {
  band: IntensityBand
  targetPercent: number
  factPercent: number
  /** |факт − цель| по округлённым процентам. */
  deviation: number
  level: PlanComplianceLevel
}

/** Сравнение распределения периода с целью блока; `bands` пусто — мало данных. */
export interface ZoneTargetComparison {
  targetBands: number[]
  bands: BandComparison[]
  totals: ZoneTimeTotals
}

export function isInsufficient(c: ZoneTargetComparison): boolean {
  return c.bands.length === 0
}

/**
 * Сравнение с целью: `null` — цели нет или выполненных тренировок нет. Покрытие по длительности меньше 50 % (или нет
 * времени в Z1..Z5) — сравнение с пустыми полосами («Мало данных по зонам»).
 */
export function compareWithTarget(totals: ZoneTimeTotals, targetZoneShare: number[] | null | undefined): ZoneTargetComparison | null {
  const target = targetBands(targetZoneShare)
  if (!target || totals.workoutsCount === 0) return null
  const enough =
    totals.durationSeconds > 0 &&
    totals.coveredDurationSeconds * 100 >= totals.durationSeconds * ZONE_TARGET_DEFAULTS.minCoveragePercent
  const fact = enough ? bandPercents(totals.secondsByZone) : null
  if (!fact) return { targetBands: target, bands: [], totals }
  const bands = INTENSITY_BANDS.map((band, i) => {
    const deviation = Math.abs(fact[i] - target[i])
    return { band, targetPercent: target[i], factPercent: fact[i], deviation, level: bandDeviationLevel(deviation) }
  })
  return { targetBands: target, bands, totals }
}

/** Превышение тяжёлой полосы над целью, п. п., если больше порога подсказки; иначе — `null`. */
export function hardExcessOverTarget(c: ZoneTargetComparison | null | undefined): number | null {
  const hard = c?.bands[2]
  if (!hard) return null
  const excess = hard.factPercent - hard.targetPercent
  return excess > ZONE_TARGET_DEFAULTS.hintHardExcess ? excess : null
}

/** Правило подсказки 4г (пока не показывается): тяжёлая полоса выше цели больше чем на 10 п. п. две недели подряд. */
export function isHardAboveTargetTwoWeeks(
  previousWeek: ZoneTargetComparison | null | undefined,
  currentWeek: ZoneTargetComparison | null | undefined,
): boolean {
  return hardExcessOverTarget(previousWeek) != null && hardExcessOverTarget(currentWeek) != null
}

/** Блок для сравнения. */
export interface ZoneBlock {
  startDate: LocalDate
  endDate: LocalDate
  targetZoneShare: number[] | null
  isDeleted?: boolean
}

/**
 * Распределение блока против его цели: с начала блока по сегодня (или по конец прошедшего блока). `null` — блок не
 * начался, цели нет или выполненных тренировок нет. Пульс у тренировок должен быть подставлен.
 */
export function blockZoneComparison(
  block: ZoneBlock,
  workouts: ZoneWorkout[],
  zones: HeartRateZones | null,
  todayDate: LocalDate,
  timeZone?: string,
): ZoneTargetComparison | null {
  if (block.isDeleted || block.targetZoneShare == null || todayDate < block.startDate) return null
  const range: LocalDateRange = { start: block.startDate, end: block.endDate < todayDate ? block.endDate : todayDate }
  return compareWithTarget(zoneTimeTotals(workoutsIn(workouts, range, timeZone), zones), block.targetZoneShare)
}

/** Распределение недели против цели блока, в который входит её понедельник; `null` — нет блока, цели или тренировок. */
export function weekZoneComparison(
  week: LocalDateRange,
  blocks: ZoneBlock[],
  workouts: ZoneWorkout[],
  zones: HeartRateZones | null,
  timeZone?: string,
): ZoneTargetComparison | null {
  const block = blocks.find((b) => !b.isDeleted && week.start >= b.startDate && week.start <= b.endDate)
  if (!block?.targetZoneShare) return null
  return compareWithTarget(zoneTimeTotals(workoutsIn(workouts, week, timeZone), zones), block.targetZoneShare)
}
