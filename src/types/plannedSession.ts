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
  /** Приоритет старта A / B / C у плановой RACE (этап 3в). */
  racePriority?: string | null
  /** Соревнование Competra, из регистрации на которое сервер создал плановую: день, вид спорта и тип — от него. */
  sourceCompetitionId?: string | null
  /** День многодневного соревнования (0 — первый). */
  sourceDay?: number | null
  /** Причина пропуска «Пропущу…» (этап 3г): ILLNESS / INJURY / FATIGUE / WEATHER / WORK / FAMILY / OTHER. */
  skipReason?: string | null
  skipNote?: string | null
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
  racePriority: string | null
  /** Веб шлёт всегда: отсутствующее поле сбросило бы пропуск. */
  skipReason: string | null
  skipNote: string | null
}
