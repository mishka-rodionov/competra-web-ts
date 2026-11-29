/**
 * Плановая тренировка дневника (этап 2 `training-plan.md`): задание на день. `plannedDate` — строка
 * `YYYY-MM-DD`, не Unix ms: план — это день, а не момент. Статус («Выполнена» / «Пропущена» / «Сегодня» /
 * «Впереди») не хранится — его выводит `src/lib/diaryPlan.ts`.
 *
 * workoutType: EASY / LONG / TEMPO / INTERVALS / TECHNIQUE / STRENGTH / RECOVERY / RACE / OTHER;
 * trainingKind: REGULAR / AZIMUTH; targetIntensityType: HEART_RATE_ZONE (1–5) / RPE (1–10).
 */
export interface PlannedSession {
  id: number
  plannedDate: string
  sportType: string
  workoutType: string
  trainingKind: string
  title: string | null
  description: string | null
  targetDurationSeconds: number | null
  targetDistanceMeters: number | null
  targetIntensityType: string | null
  targetIntensityValue: number | null
  trainingCourseId: number | null
  sortOrder: number
  /** Удалённые тоже приходят (для синка телефона) — веб их отфильтровывает. */
  isDeleted: boolean
  updatedAt: number
}

export interface PlannedSessionRequest {
  plannedSessionId: number | null
  plannedDate: string
  sportType: string
  workoutType: string
  trainingKind: string
  title: string | null
  description: string | null
  targetDurationSeconds: number | null
  targetDistanceMeters: number | null
  targetIntensityType: string | null
  targetIntensityValue: number | null
  trainingCourseId: number | null
  sortOrder: number
}
