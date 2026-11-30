/** Плановая шаблона недели: день недели 1 — пн … 7 — вс (этап 3д). */
export interface TemplateSession {
  dayOfWeek: number
  sortOrder: number | null
  sportType: string
  workoutType: string
  title: string | null
  description: string | null
  targetDurationSeconds: number | null
  targetDistanceMeters: number | null
  targetIntensityType: string | null
  targetIntensityValue: number | null
}

/** Шаблон недели: «Базовая неделя 6 ч». Удалённые тоже приходят — веб их отфильтровывает. */
export interface PlanTemplate {
  id: number
  title: string
  sessions: TemplateSession[]
  isDeleted: boolean
  updatedAt: number
}

export interface PlanTemplateRequest {
  planTemplateId: number | null
  title: string
  sessions: TemplateSession[]
}
