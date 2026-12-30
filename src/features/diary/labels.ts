/** Словари значений тренировочного дневника — ключи совпадают с enum'ами Android/бэкенда. */

export const SPORT_TYPE_OPTIONS: [string, string][] = [
  ['RUNNING', 'Бег'],
  ['CYCLING', 'Велоспорт'],
  ['SKIING', 'Лыжи'],
  // Азимутная тренировка (trainingKind = AZIMUTH) всегда записывается этим видом.
  ['ORIENTEERING', 'Спортивное ориентирование'],
  // Без трека и дистанции.
  ['STRENGTH', 'Сила / ОФП'],
  // С часов (Health Connect WALKING / HIKING) и из файлов; трек и дистанция есть.
  ['WALKING_HIKING', 'Ходьба / поход'],
  // Плавание, йога, гребля и прочее с часов: без деталей вида спорта, исходное название — в заметке.
  ['OTHER', 'Другое'],
]

/** У вида спорта есть дистанция (у «Сила / ОФП» — нет), как `SportType.hasDistance` на Android. */
export function hasDistance(sportType: string): boolean {
  return sportType !== 'STRENGTH'
}

/** Тип тренировки — что за работа (`WorkoutType` на Android и в eSport). */
export const WORKOUT_TYPE_OPTIONS: [string, string][] = [
  ['EASY', 'Лёгкая'],
  ['LONG', 'Длительная'],
  ['TEMPO', 'Темповая'],
  ['INTERVALS', 'Интервалы'],
  ['TECHNIQUE', 'Техника / карта'],
  ['STRENGTH', 'Сила / ОФП'],
  ['RECOVERY', 'Восстановление'],
  ['RACE', 'Старт'],
  ['OTHER', 'Другое'],
]

export function workoutTypeLabel(workoutType: string): string {
  return WORKOUT_TYPE_OPTIONS.find(([key]) => key === workoutType)?.[1] ?? workoutType
}

/** Подпись шкалы RPE 1–10 (как `rpeLabel` на Android). */
export function rpeLabel(value: number): string {
  if (value <= 1) return 'очень легко'
  if (value === 2) return 'легко'
  if (value <= 4) return 'умеренно'
  if (value <= 6) return 'тяжеловато'
  if (value === 7) return 'тяжело'
  if (value <= 9) return 'очень тяжело'
  return 'максимум'
}

/** У ориентирования, как у бега, записывается каденс (runDetails). */
export function hasRunDetails(sportType: string): boolean {
  return sportType === 'RUNNING' || sportType === 'ORIENTEERING'
}

export function sportTypeLabel(sportType: string): string {
  return SPORT_TYPE_OPTIONS.find(([key]) => key === sportType)?.[1] ?? sportType
}

/** Статус тренировки; `PLANNED` устарел (план — отдельная плановая), подпись — для старых записей. */
export const WORKOUT_STATUS_OPTIONS: [string, string][] = [
  ['COMPLETED', 'Выполнена'],
  ['PLANNED', 'Запланирована'],
]

export function workoutStatusLabel(status: string): string {
  return WORKOUT_STATUS_OPTIONS.find(([key]) => key === status)?.[1] ?? status
}

export const SKI_STYLE_OPTIONS: [string, string][] = [
  ['CLASSIC', 'Классика'],
  ['SKATE', 'Коньковый'],
]

export function skiStyleLabel(style: string): string {
  return SKI_STYLE_OPTIONS.find(([key]) => key === style)?.[1] ?? style
}

/** "1 ч 5 мин" / "45 мин" — компактный формат длительности для карточек списка. */
export function formatWorkoutDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  if (hours > 0 && minutes > 0) return `${hours} ч ${minutes} мин`
  if (hours > 0) return `${hours} ч`
  return `${minutes} мин`
}

/** "5.2 км" — дистанция в километрах с одним знаком после запятой. */
export function formatDistanceKm(meters: number): string {
  const km = meters / 1000
  const rounded = Math.round(km * 10) / 10
  return `${rounded} км`
}

/** Короткое название — подписи графиков и меток календаря. */
export function sportTypeShortLabel(sportType: string): string {
  if (sportType === 'ORIENTEERING') return 'Ориентирование'
  if (sportType === 'STRENGTH') return 'Сила'
  if (sportType === 'WALKING_HIKING') return 'Ходьба'
  return sportTypeLabel(sportType)
}

/**
 * Цвет вида спорта — метки календаря, столбики «Статистики», список «По видам спорта».
 * CSS-переменные из `src/index.css`, те же цвета на Android (`ChartColors.sports`). Для canvas — через `useChartColors`.
 */
export const SPORT_COLORS: Record<string, string> = {
  RUNNING: 'var(--les-chart-sport-running)',
  CYCLING: 'var(--les-chart-sport-cycling)',
  SKIING: 'var(--les-chart-sport-skiing)',
  ORIENTEERING: 'var(--les-chart-sport-orienteering)',
  STRENGTH: 'var(--les-chart-sport-strength)',
  WALKING_HIKING: 'var(--les-chart-sport-walking)',
  OTHER: 'var(--les-chart-sport-other)',
}

export function sportColor(sportType: string): string {
  return SPORT_COLORS[sportType] ?? SPORT_COLORS.OTHER
}

/** Короткая подпись приложения-источника рядом с видом спорта: «Garmin», «Polar», «Samsung Health» (как на Android). */
export function shortSourceApp(sourceApp: string): string {
  if (sourceApp === 'Garmin Connect') return 'Garmin'
  if (sourceApp === 'Polar Flow') return 'Polar'
  return sourceApp
}

/** Тренировка пришла с часов (Health Connect или облако производителя). */
export function isDeviceSource(source: string | null | undefined): boolean {
  return source === 'HEALTH_CONNECT' || source === 'POLAR'
}

/** Подпись источника в списке; нет — тренировка не с часов. */
export function deviceSourceShortLabel(workout: { source?: string | null; sourceApp?: string | null }): string | null {
  return workout.sourceApp && isDeviceSource(workout.source) ? shortSourceApp(workout.sourceApp) : null
}

/**
 * Строка «Источник» на странице тренировки (как `sourceDetailText` на Android): «Получено из Garmin Connect через Health
 * Connect», «Импорт из файла», «Дополнено из Polar Flow через Health Connect»; null — не показывать.
 */
export function sourceDetailText(workout: {
  source?: string | null
  sourceApp?: string | null
  sourceLinks?: { source: string }[]
}): string | null {
  const app = workout.sourceApp
  const viaHealthConnect = (workout.sourceLinks ?? []).some((l) => l.source === 'HEALTH_CONNECT')
  switch (workout.source) {
    case 'HEALTH_CONNECT':
      return `Получено из ${app ?? 'приложения часов'} через Health Connect`
    case 'POLAR':
      return 'Получено из Polar Flow'
    case 'FILE':
      return viaHealthConnect && app ? `Импорт из файла · есть в Health Connect (${app})` : 'Импорт из файла'
    default:
      return viaHealthConnect ? `Дополнено из ${app ?? 'приложения часов'} через Health Connect` : null
  }
}
