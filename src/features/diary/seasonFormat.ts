/** Подписи сезона и блоков (этап 3а) — те же тексты, что на Android (`presentation/common/SeasonUi.kt`). */
import { formatTotalDuration } from './diaryFormat'

export const PHASE_LABELS: Record<string, string> = {
  BASE: 'Базовый',
  BUILD: 'Развивающий',
  PEAK: 'Подводящий',
  RACE: 'Соревновательный',
  RECOVERY: 'Восстановительный',
  TRANSITION: 'Переходный',
}

export const PHASE_COLORS: Record<string, string> = {
  BASE: 'var(--les-chart-phase-base)',
  BUILD: 'var(--les-chart-phase-build)',
  PEAK: 'var(--les-chart-phase-peak)',
  RACE: 'var(--les-chart-phase-race)',
  RECOVERY: 'var(--les-chart-phase-recovery)',
  TRANSITION: 'var(--les-chart-phase-transition)',
}

/** Заготовки распределения по зонам Z1..Z5 — как на Android. */
export const ZONE_PRESETS: [string, string, number[] | null][] = [
  ['NONE', 'Не задано', null],
  ['POLARIZED', '80/20', [45, 35, 5, 10, 5]],
  ['PYRAMID', 'Пирамида', [55, 30, 10, 4, 1]],
  ['CUSTOM', 'Своё', null],
]

export function zonePresetOf(shares: number[] | null): string {
  if (!shares) return 'NONE'
  const found = ZONE_PRESETS.find(([, , s]) => s && s.join(',') === shares.join(','))
  return found ? found[0] : 'CUSTOM'
}

/** «Развивающий, 3 из 4 недель: 18 ч 40 мин из 20 ч (93 %)». */
export function blockSummaryText(
  phase: string,
  p: { weeksPassed: number; weeksCount: number; doneSeconds: number; targetSeconds: number | null; percent: number | null },
): string {
  const word = p.weeksCount % 10 === 1 && p.weeksCount % 100 !== 11 ? 'недели' : 'недель'
  const weeks = `${PHASE_LABELS[phase] ?? 'Другое'}, ${p.weeksPassed} из ${p.weeksCount} ${word}`
  const done = formatTotalDuration(p.doneSeconds)
  if (!p.targetSeconds) return `${weeks}: ${done}`
  return `${weeks}: ${done} из ${formatTotalDuration(p.targetSeconds)}${p.percent != null ? ` (${p.percent} %)` : ''}`
}
