import type { AzimuthLegResult, CoursePoint } from '../lib/azimuth'

export interface RunDetails {
  cadenceSpm: number | null
}

export interface BikeDetails {
  cadenceRpm: number | null
  powerWatts: number | null
}

/**
 * Круг тренировки (`workout_laps`, этап 4а): из импортированного файла FIT / TCX, позже — шаги структуры (4б).
 * Секунды — от `startedAt` тренировки.
 */
export interface WorkoutLap {
  lapIndex: number
  stepIndex?: number | null
  startOffsetSeconds: number
  endOffsetSeconds: number
  distanceMeters?: number | null
  avgHeartRate?: number | null
  avgPaceSecPerKm?: number | null
  targetShare?: number | null
  isManual?: boolean
}

/** Внешний id тренировки у источника: `HEALTH_CONNECT` — id записи на телефоне, `COMPETITION` — id участника. */
export interface WorkoutSourceLink {
  source: string
  externalId: string
}

/** style: "CLASSIC" | "SKATE" */
export interface SkiDetails {
  style: string | null
}

/**
 * sportType: "RUNNING" | "CYCLING" | "SKIING" | "ORIENTEERING" | "STRENGTH" | "WALKING_HIKING" | "OTHER" (незнакомое
 * значение показывается как есть — разбор терпимый). status: "COMPLETED" (веб не использует
 * IN_PROGRESS; "PLANNED" устарел — план теперь `PlannedSession`, старые PLANNED сервер перевёл в плановые).
 */
export interface Workout {
  id: number
  sportType: string
  status: string
  scheduledDate: number | null
  startedAt: number | null
  durationSeconds: number | null
  distanceMeters: number | null
  elevationGainMeters: number | null
  notes: string | null
  trackEncoded: string | null
  /** Пульс тренировки (`HeartRateCodec`, `tOffsetSec:bpm;…`) — записывает Android с BLE-пульсометра. */
  heartRateEncoded?: string | null
  avgHeartRate?: number | null
  maxHeartRate?: number | null
  /** "REGULAR" | "AZIMUTH" — тренировка азимута записывается на Android. */
  trainingKind?: string
  /** Серверный id тренировочной дистанции азимутной тренировки. */
  trainingCourseId?: number | null
  /** "BLIND" | "CORRIDOR" | "COACH". */
  azimuthMode?: string | null
  corridorHalfWidthMeters?: number | null
  medianGpsAccuracyMeters?: number | null
  /** Итоги перегонов, посчитанные телефоном во время бега. */
  azimuthLegs?: AzimuthLegResult[]
  /** Серверный id плановой, по которой выполнена тренировка. */
  plannedSessionId?: number | null
  /** EASY / LONG / TEMPO / INTERVALS / TECHNIQUE / STRENGTH / RECOVERY / RACE / OTHER; null — не указан. */
  workoutType?: string | null
  /** Субъективная тяжесть 1–10. */
  rpe?: number | null
  /**
   * APP / MANUAL / FILE / COMPETITION (этап 3в) / HEALTH_CONNECT (с часов через телефон, `watch-sync.md`, И1) / POLAR
   * (облако Polar, И2); COMPETITION и POLAR ставит сервер.
   */
  source?: string | null
  /** Кто записал тренировку у источника: «Garmin Connect», «Polar Flow», «Samsung Health». */
  sourceApp?: string | null
  /** Внешние id тренировки у источников (`workout_source_links`); веб их не меняет и не шлёт. */
  sourceLinks?: WorkoutSourceLink[]
  /** У тренировки-старта — id участника соревнования. */
  externalId?: string | null
  /** Соревнование тренировки-старта — ссылка «Результаты соревнования». */
  sourceCompetitionId?: string | null
  /** Надгробие удалённой (веб `includeDeleted` не передаёт, поэтому их не получает). */
  isDeleted?: boolean
  /** Круги по порядку (этап 4а). */
  laps?: WorkoutLap[]
  /**
   * Время по зонам, введённое вручную (этап 4е): пять секунд Z1..Z5; `null` — не введены. Учитывается только без пульса
   * (`heartRateEncoded`).
   */
  manualZoneSeconds?: number[] | null
  runDetails: RunDetails | null
  bikeDetails: BikeDetails | null
  skiDetails: SkiDetails | null
  updatedAt: number
}

/**
 * Тренировочная дистанция азимутной тренировки (`GET /diary/training-courses/{id}`, только своя).
 * source: "COMPETITION_DISTANCE" | "MANUAL" | "WEB_IMPORT" | "IOF_IMPORT".
 */
export interface TrainingCourse {
  id: number
  name: string
  points: CoursePoint[]
  mapUrl: string | null
  mapTopLeftLat: number | null
  mapTopLeftLng: number | null
  mapTopRightLat: number | null
  mapTopRightLng: number | null
  mapBottomRightLat: number | null
  mapBottomRightLng: number | null
  source: string
  sourceDistanceId: number | null
  isDeleted: boolean
  updatedAt: number
}

export interface WorkoutRequest {
  workoutId: number | null
  sportType: string
  status: string
  scheduledDate: number | null
  startedAt: number | null
  durationSeconds: number | null
  distanceMeters: number | null
  elevationGainMeters: number | null
  notes: string | null
  trackEncoded: string | null
  /** Пульс тренировки (`HeartRateCodec`, `tOffsetSec:bpm;…`) — записывает Android с BLE-пульсометра. */
  heartRateEncoded?: string | null
  avgHeartRate?: number | null
  maxHeartRate?: number | null
  /**
   * План и нагрузка: веб шлёт все три поля всегда — сервер сохраняет присланное, отсутствующее поле
   * сбросило бы привязку и RPE.
   */
  plannedSessionId: number | null
  workoutType: string | null
  rpe: number | null
  /** APP / MANUAL / FILE; null — не менять (COMPETITION ставит только сервер). */
  source?: string | null
  /** Круги — заменяют сохранённые целиком; поля нет — сервер круги не трогает (редактор их не шлёт). */
  laps?: WorkoutLap[]
  /**
   * Время по зонам вручную (этап 4е), пять секунд Z1..Z5. Сервер заменяет поле при каждом сохранении: `null` / нет
   * поля — сотрёт, поэтому правка тренировки шлёт сохранённое значение.
   */
  manualZoneSeconds?: number[] | null
  runDetails: RunDetails | null
  bikeDetails: BikeDetails | null
  skiDetails: SkiDetails | null
}
