/**
 * Сезон, блоки и годовой график — порт `domain/diary/season/SeasonPlanning.kt` из competra-android (спека
 * `training-plan-stages-3-4.md`, раздел 3).
 */
import type { LocalDate } from './diaryStats.ts'

/** Сезон по умолчанию: с 1 ноября по 31 октября, в который попадает [today]; название — по году окончания. */
export function defaultSeason(today: LocalDate): { title: string; startDate: LocalDate; endDate: LocalDate } {
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const startYear = month >= 11 ? year : year - 1
  return { title: `Сезон ${startYear + 1}`, startDate: `${startYear}-11-01`, endDate: `${startYear + 1}-10-31` }
}
