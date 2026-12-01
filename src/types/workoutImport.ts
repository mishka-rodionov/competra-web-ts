import type { WorkoutLap } from './workout'

/**
 * Черновик тренировки из файла — ответ `POST /api/diary/import` (этап 4а). Поля — как у `ImportedWorkout` в
 * competra-android и eSport; null-поля сервер не пишет, поэтому все необязательные — `?`.
 */
export interface WorkoutDraft {
  /** FIT / GPX / TCX. */
  format: string
  /** garmin / polar / suunto / coros / wahoo / strava / other; нет — не указан в файле. */
  sourceApp?: string | null
  /** RUNNING / CYCLING / SKIING / ORIENTEERING / STRENGTH / WALKING_HIKING / OTHER; нет — выбирает пользователь. */
  sportType?: string | null
  /** Вид спорта как в файле (`running`, `swimming`). */
  sportName?: string | null
  startedAt: number
  /** Без пауз (таймер часов). */
  durationSeconds: number
  elapsedSeconds: number
  distanceMeters?: number | null
  elevationGainMeters?: number | null
  trackEncoded?: string | null
  trackPointsCount: number
  heartRateEncoded?: string | null
  avgHeartRate?: number | null
  maxHeartRate?: number | null
  /** Как в файле — циклов в минуту (у бега — шаги одной ноги, в дневник × 2). */
  avgCadence?: number | null
  avgPowerWatts?: number | null
  laps: WorkoutLap[]
  /** Точки прорежены до одной в секунду (файл больше 20 МБ или 200 000 точек). */
  isThinned: boolean
}

export interface WorkoutImportResponse {
  format: string
  workouts: WorkoutDraft[]
}
