/** Словари значений тренировочного дневника — ключи совпадают с enum'ами Android/бэкенда. */

export const SPORT_TYPE_OPTIONS: [string, string][] = [
  ['RUNNING', 'Бег'],
  ['CYCLING', 'Велоспорт'],
  ['SKIING', 'Лыжи'],
  // Азимутная тренировка (trainingKind = AZIMUTH) всегда записывается этим видом.
  ['ORIENTEERING', 'Спортивное ориентирование'],
  // Без трека и дистанции.
  ['STRENGTH', 'Сила / ОФП'],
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
  return sportTypeLabel(sportType)
}

/**
 * Цвет вида спорта — метки календаря, столбики «Статистики», список «По видам спорта».
 * Те же цвета на Android (`SportTypeUi.kt`, `SportType.color()`).
 */
export const SPORT_COLORS: Record<string, string> = {
  RUNNING: '#F76707',
  CYCLING: '#1971C2',
  SKIING: '#0C8599',
  ORIENTEERING: '#2F9E44',
  STRENGTH: '#9C36B5',
}

export function sportColor(sportType: string): string {
  return SPORT_COLORS[sportType] ?? '#868E96'
}
