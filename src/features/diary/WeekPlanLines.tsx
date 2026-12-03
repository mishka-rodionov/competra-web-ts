import type { LocalDateRange } from '../../lib/diaryStats'
import type { PlannedSession } from '../../types/plannedSession'
import type { Workout } from '../../types/workout'
import { PlanProgressText } from './ComplianceViews'
import { weekPlanSummary } from './weekPlan'

/** Строки плана и нагрузки недели (пустые не показываются); процент плана — цветом шкалы выполнения (этап 4д). */
export function WeekPlanLines({
  sessions,
  workouts,
  week,
}: {
  sessions: PlannedSession[]
  workouts: Workout[]
  week: LocalDateRange
}) {
  const { progress, loadText } = weekPlanSummary(sessions, workouts, week)
  return (
    <>
      {progress.plannedCount > 0 && (
        <div>
          <PlanProgressText progress={progress} />
        </div>
      )}
      {loadText && <div>{loadText}</div>}
    </>
  )
}
