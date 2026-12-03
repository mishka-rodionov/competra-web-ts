/**
 * Календарь и статистика тренировочного дневника — порт `domain/diary/stats/` из competra-android
 * (`DiaryPeriod.kt`, `DiaryStats.kt`). Общие тестовые примеры — `scripts/diary-stats-fixtures.json`
 * (копия `domain/src/test/resources/diary/stats-fixtures.json`), проверка — `pnpm check:diary-stats`.
 *
 * Дата без времени — строка `YYYY-MM-DD`; арифметика над ней идёт в UTC, чтобы не зависеть от пояса
 * браузера. День тренировки — локальная дата `startedAt` (у запланированной — `scheduledDate`) в поясе
 * браузера или в явно переданном `timeZone`.
 */
import { zoneTimeTotals } from './diaryZones.ts'
import { HeartRateCodec, type HeartRateZones } from './heartRate.ts'

/** Дата `YYYY-MM-DD`. */
export type LocalDate = string

/** Отрезок дат включительно. */
export interface LocalDateRange {
  start: LocalDate
  end: LocalDate
}

export type DiaryPeriodType = 'WEEK' | 'MONTH' | 'YEAR'

export interface DiaryPeriod {
  type: DiaryPeriodType
  range: LocalDateRange
}

/** Поля тренировки, нужные расчёту (подходит и `Workout` из API, и пример из фикстуры). */
export interface StatsWorkout {
  id: number
  sportType: string
  status: string
  scheduledDate: number | null
  startedAt: number | null
  durationSeconds: number | null
  distanceMeters: number | null
  elevationGainMeters: number | null
  heartRateEncoded?: string | null
  /** Надгробие удалённой тренировки (веб их не запрашивает); поле — для общих примеров с Android. */
  isDeleted?: boolean
  /** Серверный id плановой, по которой выполнена тренировка. */
  plannedSessionId?: number | null
  /** Субъективная тяжесть 1–10. */
  rpe?: number | null
  /** Тип тренировки — для оценки RPE по типу в форме (этап 3б). */
  workoutType?: string | null
  /** Время по зонам вручную, пять секунд Z1..Z5 (этап 4е); учитывается только без пульса. */
  manualZoneSeconds?: number[] | null
}

export interface SportTotals {
  workoutsCount: number
  durationSeconds: number
  distanceMeters: number
  elevationGainMeters: number
}

export interface DiaryPeriodSummary extends SportTotals {
  /** Итоги по видам спорта в порядке SPORT_ORDER; виды без тренировок не входят. */
  bySport: Record<string, SportTotals>
  /**
   * Время в зонах, с (индекс 0 — ниже зон): по пульсу + вручную (этап 4е); `null` — зон нет в профиле и ручных зон
   * в периоде нет.
   */
  timeInZonesSec: number[] | null
  workoutsWithHeartRate: number
  /** Тренировок с ручными зонами (без пульса), этап 4е. */
  workoutsWithManualZones: number
}

export interface VolumeBucket {
  range: LocalDateRange
  bySport: Record<string, SportTotals>
}

export interface CumulativeVolume {
  durationSeconds: number[]
  distanceMeters: number[]
}

export interface DiaryWeekGroup<W extends StatsWorkout = StatsWorkout> {
  range: LocalDateRange
  workouts: W[]
  totals: SportTotals
}

export interface DiaryListGroups<W extends StatsWorkout = StatsWorkout> {
  upcoming: W[]
  weeks: DiaryWeekGroup<W>[]
  undated: W[]
}

/** Порядок видов спорта — как enum `SportType` на Android. */
export const SPORT_ORDER = ['RUNNING', 'CYCLING', 'SKIING', 'ORIENTEERING', 'STRENGTH', 'WALKING_HIKING', 'OTHER']

export const EMPTY_TOTALS: SportTotals = {
  workoutsCount: 0,
  durationSeconds: 0,
  distanceMeters: 0,
  elevationGainMeters: 0,
}

// ====== Даты ======

const DAY_MS = 86_400_000

function toUtcMs(date: LocalDate): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function fromUtcMs(ms: number): LocalDate {
  return new Date(ms).toISOString().slice(0, 10)
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return fromUtcMs(toUtcMs(date) + days * DAY_MS)
}

/** Номер дня недели по ISO: 1 — понедельник, 7 — воскресенье. */
export function isoDayOfWeek(date: LocalDate): number {
  const day = new Date(toUtcMs(date)).getUTCDay()
  return day === 0 ? 7 : day
}

export function compareDates(a: LocalDate, b: LocalDate): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function inRange(date: LocalDate, range: LocalDateRange): boolean {
  return date >= range.start && date <= range.end
}

export function dayCount(range: LocalDateRange): number {
  return Math.round((toUtcMs(range.end) - toUtcMs(range.start)) / DAY_MS) + 1
}

export function rangeDays(range: LocalDateRange): LocalDate[] {
  return Array.from({ length: dayCount(range) }, (_, i) => addDays(range.start, i))
}

export function intersect(a: LocalDateRange, b: LocalDateRange): LocalDateRange | null {
  const start = a.start > b.start ? a.start : b.start
  const end = a.end < b.end ? a.end : b.end
  return end < start ? null : { start, end }
}

/** Неделя: понедельник–воскресенье (ISO 8601). */
export function weekOf(date: LocalDate): LocalDateRange {
  const monday = addDays(date, 1 - isoDayOfWeek(date))
  return { start: monday, end: addDays(monday, 6) }
}

export function monthOf(date: LocalDate): LocalDateRange {
  const [y, m] = date.split('-').map(Number)
  return { start: fromUtcMs(Date.UTC(y, m - 1, 1)), end: fromUtcMs(Date.UTC(y, m, 0)) }
}

export function yearOf(date: LocalDate): LocalDateRange {
  const y = date.slice(0, 4)
  return { start: `${y}-01-01`, end: `${y}-12-31` }
}

/** Недели месячной сетки (`month` — `YYYY-MM`): с недели 1-го числа по неделю последнего. */
export function monthGrid(month: string): LocalDateRange[] {
  const range = monthOf(`${month}-01`)
  const first = weekOf(range.start).start
  const last = weekOf(range.end).start
  const weeks = Math.round((toUtcMs(last) - toUtcMs(first)) / (7 * DAY_MS)) + 1
  return Array.from({ length: weeks }, (_, i) => weekOf(addDays(first, i * 7)))
}

export function periodOf(type: DiaryPeriodType, date: LocalDate): DiaryPeriod {
  return { type, range: type === 'WEEK' ? weekOf(date) : type === 'MONTH' ? monthOf(date) : yearOf(date) }
}

/** Период той же длины на `steps` вперёд (отрицательное — назад). */
export function shiftPeriod(period: DiaryPeriod, steps: number): DiaryPeriod {
  const start = period.range.start
  if (period.type === 'WEEK') return periodOf('WEEK', addDays(start, steps * 7))
  const [y, m] = start.split('-').map(Number)
  if (period.type === 'MONTH') return periodOf('MONTH', fromUtcMs(Date.UTC(y, m - 1 + steps, 1)))
  return periodOf('YEAR', `${String(y + steps).padStart(4, '0')}-01-01`)
}

export function previousPeriod(period: DiaryPeriod): DiaryPeriod {
  return shiftPeriod(period, -1)
}

const formatters = new Map<string, Intl.DateTimeFormat>()

/** Локальная дата момента `ms` в поясе `timeZone` (по умолчанию — пояс браузера). */
export function localDateOf(ms: number, timeZone?: string): LocalDate {
  const key = timeZone ?? ''
  let formatter = formatters.get(key)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    formatters.set(key, formatter)
  }
  return formatter.format(new Date(ms))
}

/** Сегодня в поясе браузера. */
export function today(timeZone?: string): LocalDate {
  return localDateOf(Date.now(), timeZone)
}

// ====== Тренировки ======

function sortMillis(w: StatsWorkout): number {
  return (w.status === 'PLANNED' ? (w.scheduledDate ?? w.startedAt) : (w.startedAt ?? w.scheduledDate)) ?? 0
}

/** День тренировки: у выполненной — по `startedAt`, у запланированной — по `scheduledDate`. */
export function workoutLocalDate(w: StatsWorkout, timeZone?: string): LocalDate | null {
  const ms = w.status === 'PLANNED' ? (w.scheduledDate ?? w.startedAt) : (w.startedAt ?? w.scheduledDate)
  return ms == null ? null : localDateOf(ms, timeZone)
}

/** В итоги идут только выполненные, не удалённые, со `startedAt`. */
export function isCountedInStats(w: StatsWorkout): boolean {
  return w.status === 'COMPLETED' && !w.isDeleted && w.startedAt != null
}

function addTotals(a: SportTotals, b: SportTotals): SportTotals {
  return {
    workoutsCount: a.workoutsCount + b.workoutsCount,
    durationSeconds: a.durationSeconds + b.durationSeconds,
    distanceMeters: a.distanceMeters + b.distanceMeters,
    elevationGainMeters: a.elevationGainMeters + b.elevationGainMeters,
  }
}

/** Вклад одной тренировки; пустые поля — ноль. */
export function workoutTotals(w: StatsWorkout): SportTotals {
  return {
    workoutsCount: 1,
    durationSeconds: w.durationSeconds ?? 0,
    distanceMeters: w.distanceMeters ?? 0,
    elevationGainMeters: w.elevationGainMeters ?? 0,
  }
}

export function totalsOf(workouts: StatsWorkout[]): SportTotals {
  return workouts.filter(isCountedInStats).reduce((acc, w) => addTotals(acc, workoutTotals(w)), EMPTY_TOTALS)
}

export function sumTotals(items: SportTotals[]): SportTotals {
  return items.reduce(addTotals, EMPTY_TOTALS)
}

/** Итоги по видам спорта: сначала известные в порядке SPORT_ORDER, незнакомые — следом. */
export function totalsBySport(workouts: StatsWorkout[]): Record<string, SportTotals> {
  const grouped = new Map<string, StatsWorkout[]>()
  for (const w of workouts.filter(isCountedInStats)) {
    const list = grouped.get(w.sportType) ?? []
    list.push(w)
    grouped.set(w.sportType, list)
  }
  const keys = [
    ...SPORT_ORDER.filter((s) => grouped.has(s)),
    ...[...grouped.keys()].filter((s) => !SPORT_ORDER.includes(s)),
  ]
  const result: Record<string, SportTotals> = {}
  for (const key of keys) result[key] = totalsOf(grouped.get(key)!)
  return result
}

/**
 * Итог по тренировкам (обычно уже отобранным по периоду). Время в зонах — по текущим зонам профиля
 * из пульса каждой тренировки, у тренировок без пульса — введённое вручную (этап 4е, `zoneTimeTotals`).
 */
export function summarize(workouts: StatsWorkout[], zones: HeartRateZones | null): DiaryPeriodSummary {
  const counted = workouts.filter(isCountedInStats)
  const totals = totalsOf(counted)
  const withHeartRate = counted.filter(
    (w) => HeartRateCodec.decode(w.startedAt as number, w.heartRateEncoded).length > 0,
  ).length
  const zoneTime = zoneTimeTotals(counted, zones)
  return {
    ...totals,
    bySport: totalsBySport(counted),
    timeInZonesSec: zones != null || zoneTime.manual > 0 ? zoneTime.secondsByZone : null,
    workoutsWithHeartRate: withHeartRate,
    workoutsWithManualZones: zoneTime.manual,
  }
}

export function workoutsIn<W extends StatsWorkout>(
  workouts: W[],
  range: LocalDateRange,
  timeZone?: string,
): W[] {
  return workouts.filter((w) => {
    const date = workoutLocalDate(w, timeZone)
    return date != null && inRange(date, range)
  })
}

export function bucketTotal(bucket: VolumeBucket): SportTotals {
  return sumTotals(Object.values(bucket.bySport))
}

/**
 * Корзины объёма: семь дней недели; недели месяца, обрезанные по его дням; недели года, чей
 * понедельник в этом году, целиком (неделя на границе года — году своего понедельника).
 */
export function volumeBuckets(
  workouts: StatsWorkout[],
  period: DiaryPeriod,
  timeZone?: string,
): VolumeBucket[] {
  const ranges = bucketRanges(period)
  const byDay = new Map<LocalDate, StatsWorkout[]>()
  for (const w of workouts.filter(isCountedInStats)) {
    const date = workoutLocalDate(w, timeZone) as LocalDate
    const list = byDay.get(date) ?? []
    list.push(w)
    byDay.set(date, list)
  }
  return ranges.map((range) => ({
    range,
    bySport: totalsBySport(rangeDays(range).flatMap((d) => byDay.get(d) ?? [])),
  }))
}

/**
 * Дни корзин графика периода — общие для объёма (`volumeBuckets`) и нагрузки (`loadBuckets` в
 * `trainingLoad.ts`): дни недели, недели месяца (обрезанные по месяцу) или недели года целиком.
 */
export function bucketRanges(period: DiaryPeriod): LocalDateRange[] {
  if (period.type === 'WEEK') return rangeDays(period.range).map((d) => ({ start: d, end: d }))
  if (period.type === 'MONTH') {
    return monthGrid(period.range.start.slice(0, 7))
      .map((w) => intersect(w, period.range))
      .filter((r): r is LocalDateRange => r != null)
  }
  const jan1 = period.range.start
  let monday = addDays(jan1, (8 - isoDayOfWeek(jan1)) % 7)
  const ranges: LocalDateRange[] = []
  while (monday <= period.range.end) {
    ranges.push(weekOf(monday))
    monday = addDays(monday, 7)
  }
  return ranges
}

/** Накопительный объём года по дням: индекс — день года − 1. */
export function cumulativeVolume(
  workouts: StatsWorkout[],
  year: number,
  timeZone?: string,
): CumulativeVolume {
  const range = yearOf(`${String(year).padStart(4, '0')}-01-01`)
  const days = dayCount(range)
  const duration = new Array<number>(days).fill(0)
  const distance = new Array<number>(days).fill(0)
  for (const w of workoutsIn(workouts, range, timeZone).filter(isCountedInStats)) {
    const index = dayCount({ start: range.start, end: workoutLocalDate(w, timeZone) as LocalDate }) - 1
    duration[index] += w.durationSeconds ?? 0
    distance[index] += w.distanceMeters ?? 0
  }
  for (let i = 1; i < days; i++) {
    duration[i] += duration[i - 1]
    distance[i] += distance[i - 1]
  }
  return { durationSeconds: duration, distanceMeters: distance }
}

/** Разница с прошлым периодом, %, `Math.round` (половина вверх); `null` — у прошлого нет данных. */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null
  return Math.round(((current - previous) * 100) / previous)
}

/** Список по неделям: «Запланировано» (сегодня и позже) сверху, затем недели, новые сверху. */
export function groupByWeeks<W extends StatsWorkout>(
  workouts: W[],
  todayDate: LocalDate,
  timeZone?: string,
): DiaryListGroups<W> {
  const visible = workouts.filter((w) => !w.isDeleted && w.status !== 'IN_PROGRESS')
  const upcoming: W[] = []
  const undated: W[] = []
  const weeks = new Map<LocalDate, W[]>()
  for (const w of visible) {
    const date = workoutLocalDate(w, timeZone)
    if (date == null) undated.push(w)
    else if (w.status === 'PLANNED' && date >= todayDate) upcoming.push(w)
    else {
      const start = weekOf(date).start
      const list = weeks.get(start) ?? []
      list.push(w)
      weeks.set(start, list)
    }
  }
  return {
    upcoming: [...upcoming].sort((a, b) => sortMillis(a) - sortMillis(b)),
    weeks: [...weeks.entries()]
      .sort(([a], [b]) => compareDates(b, a))
      .map(([start, items]) => ({
        range: weekOf(start),
        workouts: [...items].sort((a, b) => sortMillis(b) - sortMillis(a)),
        totals: totalsOf(items),
      })),
    undated,
  }
}

/** Тренировки по дням для месячной сетки (без удалённых и идущей live-тренировки). */
export function workoutsByDay<W extends StatsWorkout>(workouts: W[], timeZone?: string): Map<LocalDate, W[]> {
  const result = new Map<LocalDate, W[]>()
  for (const w of workouts) {
    if (w.isDeleted || w.status === 'IN_PROGRESS') continue
    const date = workoutLocalDate(w, timeZone)
    if (date == null) continue
    const list = result.get(date) ?? []
    list.push(w)
    result.set(date, list)
  }
  for (const list of result.values()) list.sort((a, b) => sortMillis(a) - sortMillis(b))
  return result
}

/** Дни соревнования в его поясе (у однодневного — один), не больше 31. */
export function competitionDays(startDate: number, endDate: number | null, timeZoneId: string): LocalDate[] {
  let zone: string | undefined = timeZoneId
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: zone })
  } catch {
    zone = undefined
  }
  const first = localDateOf(startDate, zone)
  const lastRaw = endDate != null ? localDateOf(endDate, zone) : first
  const last = lastRaw < first ? first : lastRaw
  const days: LocalDate[] = []
  for (let d = first; d <= last && days.length < 31; d = addDays(d, 1)) days.push(d)
  return days
}
