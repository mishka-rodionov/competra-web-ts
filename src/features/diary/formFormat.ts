/** Подписи формы (этап 3б) — те же тексты, что на Android (`presentation/common/FormUi.kt`). */
import { freshnessRatio, freshnessZone, roundHalfUp, type FormDay, type FreshnessZone } from '../../lib/trainingForm'

export const FRESHNESS_LABELS: Record<FreshnessZone, string> = {
  HIGH_FATIGUE: 'Высокая усталость',
  BUILDING: 'Развивающая нагрузка',
  MAINTAINING: 'Поддержание',
  FRESH: 'Свежесть — готов к старту',
  DETRAINING: 'Потеря формы',
}

export const FRESHNESS_SHORT: Record<FreshnessZone, string> = {
  HIGH_FATIGUE: 'высокая усталость',
  BUILDING: 'развивающая',
  MAINTAINING: 'поддержание',
  FRESH: 'свежесть',
  DETRAINING: 'потеря формы',
}

export const FRESHNESS_COLORS: Record<FreshnessZone, string> = {
  HIGH_FATIGUE: 'var(--les-chart-form-high-fatigue)',
  BUILDING: 'var(--les-chart-form-building)',
  MAINTAINING: 'var(--les-chart-form-maintaining)',
  FRESH: 'var(--les-chart-form-fresh)',
  DETRAINING: 'var(--les-chart-form-detraining)',
}

/** «−12 %», «+18 %»; null — фитнеса ещё нет. */
export function freshnessText(day: FormDay): string | null {
  const ratio = freshnessRatio(day)
  if (ratio == null) return null
  const v = roundHalfUp(ratio)
  return v > 0 ? `+${v} %` : v < 0 ? `−${-v} %` : '0 %'
}

/** «Форма 412 · свежесть −12 % (развивающая)». */
export function formCardText(day: FormDay): string {
  const fitness = `Форма ${roundHalfUp(day.ctl)}`
  const freshness = freshnessText(day)
  if (!freshness) return fitness
  const zone = freshnessZone(day)
  return `${fitness} · свежесть ${freshness}${zone ? ` (${FRESHNESS_SHORT[zone]})` : ''}`
}
