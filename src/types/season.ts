/** Сезон дневника (этап 3а). Даты — `YYYY-MM-DD`. Удалённые тоже приходят — веб их отфильтровывает. */
export interface Season {
  id: number
  title: string
  startDate: string
  endDate: string
  goal: string | null
  isDeleted: boolean
  updatedAt: number
}

export interface SeasonRequest {
  seasonId: number | null
  title: string
  startDate: string
  endDate: string
  goal: string | null
}

/**
 * Блок плана: 1–8 целых недель (пн–вс). phase: BASE / BUILD / PEAK / RACE / RECOVERY / TRANSITION;
 * targetZoneShare — доли Z1..Z5, сумма 100.
 */
export interface TrainingBlock {
  id: number
  seasonId: number | null
  startDate: string
  endDate: string
  phase: string
  title: string | null
  targetWeeklyDurationSeconds: number | null
  targetZoneShare: number[] | null
  notes: string | null
  isDeleted: boolean
  updatedAt: number
}

export interface TrainingBlockRequest {
  trainingBlockId: number | null
  seasonId: number | null
  startDate: string
  endDate: string
  phase: string
  title: string | null
  targetWeeklyDurationSeconds: number | null
  targetZoneShare: number[] | null
  notes: string | null
}
