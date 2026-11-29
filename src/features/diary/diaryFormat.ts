/** Подписи календаря и статистики дневника — те же, что на Android (`DiaryFormat.kt`). */
import type { LocalDate, LocalDateRange, SportTotals } from '../../lib/diaryStats'

const SHORT_MONTHS = ['янв', 'февр', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сент', 'окт', 'нояб', 'дек']
const MONTH_NAMES = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const MONTH_GENITIVE = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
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
  const day = (y: number, m: number, d: number, year: boolean) => `${d} ${SHORT_MONTHS[m - 1]}${year ? ` ${y}` : ''}`
  if (range.start === range.end) return day(sy, sm, sd, withYear)
  if (sy === ey && sm === em) return `${sd}–${day(ey, em, ed, withYear)}`
  if (sy === ey) return `${day(sy, sm, sd, false)} – ${day(ey, em, ed, withYear)}`
  return `${day(sy, sm, sd, true)} – ${day(ey, em, ed, true)}`
}

/** «1 тренировка», «3 тренировки», «5 тренировок». */
export function workoutsCountText(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100
  const word = mod10 === 1 && mod100 !== 11 ? 'тренировка' : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? 'тренировки' : 'тренировок'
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
