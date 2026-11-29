import type { AzimuthLegResult, CoursePoint } from '../lib/azimuth'

export interface RunDetails {
  cadenceSpm: number | null
}

export interface BikeDetails {
  cadenceRpm: number | null
  powerWatts: number | null
}

/** style: "CLASSIC" | "SKATE" */
export interface SkiDetails {
  style: string | null
}

/** sportType: "RUNNING" | "CYCLING" | "SKIING" | "ORIENTEERING". status: "PLANNED" | "COMPLETED" (веб не использует IN_PROGRESS). */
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
  runDetails: RunDetails | null
  bikeDetails: BikeDetails | null
  skiDetails: SkiDetails | null
}
