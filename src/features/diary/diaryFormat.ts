/** Подписи календаря и статистики дневника — те же, что на Android (`DiaryFormat.kt`). */
import type { PlannedSession } from '../../types/plannedSession'
import type { PlanProgress, PlannedSessionStatus } from '../../lib/diaryPlan'
import type { LoadSummary } from '../../lib/trainingLoad'
import { workoutTypeLabel } from './labels'
import type { LocalDate, LocalDateRange, SportTotals } from '../../lib/diaryStats'

const SHORT_MONTHS = ['янв', 'февр', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сент', 'окт', 'нояб', 'дек']
const MONTH_NAMES = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
]
const MONTH_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
]
const WEEKDAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье']

export const WEEKDAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

function parts(date: LocalDate): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number)
  return [y, m, d]
}

/** «Декабрь 2026» по `YYYY-MM`. */
export function monthTitle(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${MONTH_NAMES[m - 1]} ${y}`
}

/** «Вторник, 1 декабря» (год — если не текущий). */
export function dayTitle(date: LocalDate, todayDate: LocalDate): string {
  const [y, m, d] = parts(date)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  const weekday = WEEKDAYS[dow === 0 ? 6 : dow - 1]
  return `${weekday}, ${d} ${MONTH_GENITIVE[m - 1]}${y !== parts(todayDate)[0] ? ` ${y}` : ''}`
}

/** «1–7 дек», «30 нояб – 6 дек»; год — если отрезок не в `currentYear`. */
export function shortRangeTitle(range: LocalDateRange, currentYear: number): string {
  const [sy, sm, sd] = parts(range.start)
  const [ey, em, ed] = parts(range.end)
  const withYear = sy !== currentYear || ey !== currentYear
  const day = (y: number, m: number, d: number, year: boolean) =>
    `${d} ${SHORT_MONTHS[m - 1]}${year ? ` ${y}` : ''}`
  if (range.start === range.end) return day(sy, sm, sd, withYear)
  if (sy === ey && sm === em) return `${sd}–${day(ey, em, ed, withYear)}`
  if (sy === ey) return `${day(sy, sm, sd, false)} – ${day(ey, em, ed, withYear)}`
  return `${day(sy, sm, sd, true)} – ${day(ey, em, ed, true)}`
}

/** «1 тренировка», «3 тренировки», «5 тренировок». */
export function workoutsCountText(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100
  const word =
    mod10 === 1 && mod100 !== 11
      ? 'тренировка'
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? 'тренировки'
        : 'тренировок'
  return `${count} ${word}`
}

/** «5 ч 20 мин», «45 мин», «0 мин». */
export function formatTotalDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  if (hours > 0 && minutes > 0) return `${hours} ч ${minutes} мин`
  if (hours > 0) return `${hours} ч`
  return `${minutes} мин`
}

/** «42,3 км» — один знак, запятая. */
export function formatKm(meters: number): string {
  const tenths = Math.round(meters / 100)
  return `${Math.floor(tenths / 10)},${tenths % 10} км`
}

/** «4 тренировки · 5 ч 20 мин · 42,3 км»; пустые части опускаются. */
export function totalsSummaryText(totals: SportTotals): string {
  if (totals.workoutsCount === 0) return 'Нет выполненных тренировок'
  const result = [workoutsCountText(totals.workoutsCount)]
  if (totals.durationSeconds > 0) result.push(formatTotalDuration(totals.durationSeconds))
  if (totals.distanceMeters > 0) result.push(formatKm(totals.distanceMeters))
  return result.join(' · ')
}

// ====== План и нагрузка (этап 2 training-plan.md) — те же тексты, что `PlanUi.kt` на Android ======

/** Название плановой: «Интервалы 3×10′ Z4». */
export function plannedTitle(s: {
  trainingKind: string
  workoutType: string
  title: string | null
  racePriority?: string | null
}): string {
  // Старт: «Старт · A · Иркутская весна» (этап 3в).
  if (s.workoutType === 'RACE') {
    return [workoutTypeLabel(s.workoutType), s.racePriority || null, s.title?.trim() || null].filter(Boolean).join(' · ')
  }
  const type = s.trainingKind === 'AZIMUTH' ? 'Азимут' : workoutTypeLabel(s.workoutType)
  return [type, s.title?.trim() || null].filter(Boolean).join(' ')
}

/** Строка результата тренировки-старта — первая строка заметки, её пишет сервер; null — не старт. */
export function raceResultLine(w: { source?: string | null; notes: string | null }): string | null {
  if (w.source !== 'COMPETITION') return null
  return w.notes?.split('\n')[0]?.trim() || null
}

/** Страница результатов соревнования. */
export function competitionResultsPath(competitionId: string): string {
  return `/competition/${competitionId}`
}

/** «Z2» / «RPE 7»; пусто — не задана. */
export function intensityLabel(type: string | null, value: number | null): string | null {
  if (value == null) return null
  if (type === 'HEART_RATE_ZONE') return `Z${value}`
  if (type === 'RPE') return `RPE ${value}`
  return null
}

/** Цели плановой: «60 мин · 10,0 км · Z2». */
export function plannedTargetsText(s: PlannedSession): string {
  return [
    s.targetDurationSeconds != null ? formatTotalDuration(s.targetDurationSeconds) : null,
    s.targetDistanceMeters != null ? formatKm(s.targetDistanceMeters) : null,
    intensityLabel(s.targetIntensityType, s.targetIntensityValue),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Факт рядом с планом: «58 мин · 9,8 км · RPE 6». */
export function workoutFactText(w: {
  durationSeconds: number | null
  distanceMeters: number | null
  rpe?: number | null
}): string {
  return [
    w.durationSeconds != null ? formatTotalDuration(w.durationSeconds) : null,
    w.distanceMeters ? formatKm(w.distanceMeters) : null,
    w.rpe != null ? `RPE ${w.rpe}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

export const PLAN_STATUS_LABELS: Record<PlannedSessionStatus, string> = {
  DONE: 'Выполнена',
  MISSED: 'Пропущена',
  TODAY: 'Сегодня',
  UPCOMING: 'Впереди',
  SKIPPED: 'Пропущена',
}

/** Причины пропуска строчными (этап 3г) — как на Android. */
export const SKIP_REASON_LABELS: Record<string, string> = {
  ILLNESS: 'болезнь',
  INJURY: 'травма',
  FATIGUE: 'усталость',
  WEATHER: 'погода',
  WORK: 'работа',
  FAMILY: 'семья',
  OTHER: 'другое',
}

/** «1 — болезнь, 2 — работа» в порядке причин. */
export function skipsText(skips: Record<string, number>): string {
  return Object.keys(SKIP_REASON_LABELS)
    .filter((r) => skips[r])
    .map((r) => `${skips[r]} — ${SKIP_REASON_LABELS[r]}`)
    .join(', ')
}

/** Статус с причиной: «Пропущу: болезнь» (сегодня и позже), «Пропущена: болезнь». */
export function plannedStatusText(
  s: { plannedDate: string; skipReason?: string | null },
  status: PlannedSessionStatus,
  todayDate: string,
): string {
  if (status !== 'SKIPPED' || !s.skipReason) return PLAN_STATUS_LABELS[status]
  return `${s.plannedDate < todayDate ? 'Пропущена' : 'Пропущу'}: ${SKIP_REASON_LABELS[s.skipReason] ?? 'другое'}`
}

/** «План 6 ч · сделано 4 ч 40 мин (78 %) · 4 из 5»; без длительностей — «План: выполнено 4 из 5»; без плана — null. */
export function planProgressText(p: PlanProgress): string | null {
  const parts = planProgressParts(p)
  if (!parts) return null
  return `${parts.before}${parts.percent != null ? ` (${parts.percent})` : ''}${parts.after}`
}

/** Части {@link planProgressText}: до процента, процент («78 %»), после — для строки с окрашенным процентом (этап 4д). */
export function planProgressParts(
  p: PlanProgress,
): { before: string; percent: string | null; after: string } | null {
  if (p.plannedCount === 0) return null
  const skips = p.skippedByReason && Object.keys(p.skippedByReason).length ? ` (${skipsText(p.skippedByReason)})` : ''
  const done = `${p.doneCount} из ${p.plannedCount}${skips}`
  if (p.plannedDurationSeconds <= 0) return { before: `План: выполнено ${done}`, percent: null, after: '' }
  return {
    before: `План ${formatTotalDuration(p.plannedDurationSeconds)} · сделано ${formatTotalDuration(p.doneDurationSeconds)}`,
    percent: p.percent != null ? `${p.percent} %` : null,
    after: ` · ${done}`,
  }
}

/** «по 4 из 5 тренировок». */
export function loadCoverageText(l: LoadSummary): string {
  return `по ${l.workoutsWithRpe} из ${workoutsCountText(l.workoutsCount)}`
}

/** «Нагрузка 988 · +12 % к прошлой · по 3 из 4 тренировок»; без RPE — подсказка; без тренировок — null. */
export function loadSummaryText(
  l: LoadSummary,
  change: number | null,
  previousLabel = 'к прошлой',
): string | null {
  if (l.workoutsCount === 0) return null
  if (l.workoutsWithRpe === 0) return 'Нагрузка: поставьте RPE после тренировки'
  const parts = [`Нагрузка ${l.sessionRpe}`]
  if (change != null) parts.push(`${change > 0 ? '+' : ''}${change} % ${previousLabel}`)
  parts.push(loadCoverageText(l))
  return parts.join(' · ')
}
