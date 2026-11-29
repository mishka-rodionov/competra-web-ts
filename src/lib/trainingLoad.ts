/**
 * Нагрузка тренировки — порт `domain/diary/load/TrainingLoad.kt` из competra-android. Не хранится —
 * считается на лету. Две меры с разными шкалами **не смешиваются**:
 *
 * - sRPE (Foster) — `RPE × минуты`; основная, работает без пульсометра;
 * - TRIMP (Edwards) — `Σ минуты в зоне i × i`; дополнительная, только у тренировок с пульсом.
 *
 * Общие примеры — `scripts/diary-load-fixtures.json`, проверка — `pnpm check:diary-load`.
 */
import { HeartRateCodec, timeInZonesSec, type HeartRateZones } from './heartRate.ts'
import {
  bucketRanges,
  inRange,
  isCountedInStats,
  workoutLocalDate,
  type DiaryPeriod,
  type LocalDateRange,
  type StatsWorkout,
} from './diaryStats.ts'
import type { PlanSession } from './diaryPlan.ts'

/** sRPE тренировки: `RPE × минуты`; `null` — нет RPE (1–10) или длительности. */
export function sessionRpe(w: Pick<StatsWorkout, 'rpe' | 'durationSeconds'>): number | null {
  const rpe = w.rpe
  if (rpe == null || rpe < 1 || rpe > 10) return null
  const seconds = w.durationSeconds
  if (seconds == null || seconds <= 0) return null
  return Math.round((rpe * seconds) / 60)
}

/** TRIMP по времени в зонах (индекс 0 — ниже первой зоны, не считается). */
export function trimp(timeInZones: number[]): number {
  return Math.round(timeInZones.reduce((sum, sec, zone) => (zone === 0 ? sum : sum + (sec / 60) * zone), 0))
}

/** TRIMP тренировки по текущим зонам; `null` — нет зон или пульса. */
export function workoutTrimp(w: StatsWorkout, zones: HeartRateZones | null): number | null {
  if (zones == null || w.startedAt == null) return null
  const samples = HeartRateCodec.decode(w.startedAt, w.heartRateEncoded ?? null)
  if (samples.length === 0) return null
  return trimp(timeInZonesSec(samples, zones))
}

/** Нагрузка за отрезок. */
export interface LoadSummary {
  /** Сумма sRPE тренировок с RPE. */
  sessionRpe: number
  /** Тренировок с RPE — покрытие «по 4 из 5 тренировок». */
  workoutsWithRpe: number
  workoutsCount: number
  /** Сумма TRIMP; `null` — зоны не переданы. */
  trimp: number | null
  workoutsWithHeartRate: number
}

/** Нагрузка тренировок (выполненных, не удалённых, со startedAt); TRIMP — только если переданы зоны. */
export function loadOf(workouts: StatsWorkout[], zones: HeartRateZones | null = null): LoadSummary {
  const counted = workouts.filter(isCountedInStats)
  const rpeValues = counted.map(sessionRpe).filter((v): v is number => v != null)
  const trimpValues = zones
    ? counted.map((w) => workoutTrimp(w, zones)).filter((v): v is number => v != null)
    : null
  return {
    sessionRpe: rpeValues.reduce((a, b) => a + b, 0),
    workoutsWithRpe: rpeValues.length,
    workoutsCount: counted.length,
    trimp: trimpValues ? trimpValues.reduce((a, b) => a + b, 0) : null,
    workoutsWithHeartRate: trimpValues?.length ?? 0,
  }
}

/** Нагрузка тренировок, чей день попадает в отрезок. */
export function loadIn(
  workouts: StatsWorkout[],
  range: LocalDateRange,
  timeZone?: string,
  zones: HeartRateZones | null = null,
): LoadSummary {
  return loadOf(
    workouts.filter((w) => {
      const d = workoutLocalDate(w, timeZone)
      return d != null && inRange(d, range)
    }),
    zones,
  )
}

/** Корзина нагрузки и плана — те же корзины, что у объёма. */
export interface LoadBucket {
  range: LocalDateRange
  load: LoadSummary
  /** Сумма целевых длительностей плановых корзины — контур столбика объёма. */
  plannedDurationSeconds: number
  plannedDistanceMeters: number
}

export function loadBuckets(
  workouts: StatsWorkout[],
  sessions: PlanSession[],
  period: DiaryPeriod,
  timeZone?: string,
): LoadBucket[] {
  const active = sessions.filter((s) => !s.isDeleted)
  return bucketRanges(period).map((range) => {
    const planned = active.filter((s) => inRange(s.plannedDate, range))
    return {
      range,
      load: loadIn(workouts, range, timeZone),
      plannedDurationSeconds: planned.reduce((sum, s) => sum + (s.targetDurationSeconds ?? 0), 0),
      plannedDistanceMeters: planned.reduce((sum, s) => sum + (s.targetDistanceMeters ?? 0), 0),
    }
  })
}
