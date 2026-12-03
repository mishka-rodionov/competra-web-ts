import { planProgress, type PlanProgress } from '../../lib/diaryPlan'
import { addDays, percentChange, type LocalDateRange } from '../../lib/diaryStats'
import { loadIn } from '../../lib/trainingLoad'
import type { PlannedSession } from '../../types/plannedSession'
import type { Workout } from '../../types/workout'
import { loadSummaryText } from './diaryFormat'

/**
 * План и факт и нагрузка недели: план — для строки «План 6 ч · сделано 4 ч 40 мин (78 %) · 4 из 5» с процентом цветом
 * шкалы выполнения (`PlanProgressText`, этап 4д), нагрузка — «Нагрузка 988 · +12 % к прошлой · по 3 из 4 тренировок»
 * (`null` — без тренировок).
 */
export function weekPlanSummary(
  sessions: PlannedSession[],
  workouts: Workout[],
  week: LocalDateRange,
): { progress: PlanProgress; loadText: string | null } {
  const load = loadIn(workouts, week)
  const previous = loadIn(workouts, { start: addDays(week.start, -7), end: addDays(week.end, -7) })
  const change = load.workoutsWithRpe > 0 ? percentChange(load.sessionRpe, previous.sessionRpe) : null
  return { progress: planProgress(sessions, workouts, week), loadText: loadSummaryText(load, change) }
}
