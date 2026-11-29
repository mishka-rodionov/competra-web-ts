import { planProgress } from '../../lib/diaryPlan'
import { addDays, percentChange, type LocalDateRange } from '../../lib/diaryStats'
import { loadIn } from '../../lib/trainingLoad'
import type { PlannedSession } from '../../types/plannedSession'
import type { Workout } from '../../types/workout'
import { loadSummaryText, planProgressText } from './diaryFormat'

/**
 * План и факт и нагрузка недели: «План 6 ч · сделано 4 ч 40 мин (78 %) · 4 из 5», «Нагрузка 988 · +12 % к
 * прошлой · по 3 из 4 тренировок». Пустые строки опускаются.
 */
export function weekPlanLines(
  sessions: PlannedSession[],
  workouts: Workout[],
  week: LocalDateRange,
): string[] {
  const load = loadIn(workouts, week)
  const previous = loadIn(workouts, { start: addDays(week.start, -7), end: addDays(week.end, -7) })
  const change = load.workoutsWithRpe > 0 ? percentChange(load.sessionRpe, previous.sessionRpe) : null
  return [planProgressText(planProgress(sessions, workouts, week)), loadSummaryText(load, change)].filter(
    (v): v is string => v != null,
  )
}
