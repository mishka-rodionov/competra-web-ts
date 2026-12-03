/**
 * Цвет выполнения плана (спека `training-plan-stages-3-4.md`, этап 4д, раздел 13.2) — порт
 * `domain/diary/plan/PlanCompliance.kt` из competra-android. Общие тестовые примеры —
 * `scripts/diary-compliance-fixtures.json` (копия `domain/src/test/resources/diary/compliance-fixtures.json`),
 * проверка — `pnpm check:diary-compliance`.
 */
import { plannedSessionStatus, type PlanProgress, type PlanSession } from './diaryPlan.ts'
import type { LocalDate, StatsWorkout } from './diaryStats.ts'

/** Пороги шкалы, %, включительно: 80–120 — зелёный, 50–150 — жёлтый, дальше — оранжевый. */
export const PLAN_COMPLIANCE_DEFAULTS = {
  greenMin: 80,
  greenMax: 120,
  yellowMin: 50,
  yellowMax: 150,
} as const

/**
 * Уровень выполнения: GREEN / YELLOW / ORANGE — по доле; NEUTRAL — выполнена, но доли нет (нет цели или факта);
 * MISSED — пропущена без причины (красный контур); SKIPPED — пропущена с причиной (серый контур).
 */
export type PlanComplianceLevel = 'GREEN' | 'YELLOW' | 'ORANGE' | 'NEUTRAL' | 'MISSED' | 'SKIPPED'

/** Выполнение плановой: уровень, доля `факт / план` и она же в процентах (уровень — по проценту). */
export interface PlanCompliance {
  level: PlanComplianceLevel
  ratio: number | null
  percent: number | null
}

/** Уровень по проценту выполнения — для плановой и итога недели. */
export function complianceLevel(percent: number): PlanComplianceLevel {
  const t = PLAN_COMPLIANCE_DEFAULTS
  if (percent >= t.greenMin && percent <= t.greenMax) return 'GREEN'
  if (percent >= t.yellowMin && percent <= t.yellowMax) return 'YELLOW'
  return 'ORANGE'
}

/**
 * Выполнение плановой при привязанной тренировке на день `todayDate`; `null` — не окрашивается (впереди, сегодня без
 * выполненной тренировки, старт RACE). Доля — по длительности, если задана цель длительности, иначе по дистанции.
 */
export function complianceOf(
  planned: PlanSession,
  linked: StatsWorkout | null | undefined,
  todayDate: LocalDate,
): PlanCompliance | null {
  if (planned.workoutType === 'RACE') return null
  switch (plannedSessionStatus(planned, linked, todayDate)) {
    case 'DONE':
      return doneCompliance(planned, linked as StatsWorkout)
    case 'MISSED':
      return { level: 'MISSED', ratio: null, percent: null }
    case 'SKIPPED':
      return { level: 'SKIPPED', ratio: null, percent: null }
    default:
      return null
  }
}

function doneCompliance(planned: PlanSession, workout: StatsWorkout): PlanCompliance {
  const targetDuration =
    planned.targetDurationSeconds && planned.targetDurationSeconds > 0 ? planned.targetDurationSeconds : null
  const targetDistance =
    planned.targetDistanceMeters && planned.targetDistanceMeters > 0 ? planned.targetDistanceMeters : null
  const [fact, target] =
    targetDuration != null
      ? [workout.durationSeconds, targetDuration]
      : targetDistance != null
        ? [workout.distanceMeters, targetDistance]
        : [null, null]
  if (fact == null || target == null) return { level: 'NEUTRAL', ratio: null, percent: null }
  // Math.round — половина вверх, как Math.round в Kotlin для неотрицательных.
  const percent = Math.round((fact * 100) / target)
  return { level: complianceLevel(percent), ratio: fact / target, percent }
}

/** Уровень итога недели (периода) по проценту; `null` — в плане нет длительностей. */
export function progressComplianceLevel(progress: PlanProgress): PlanComplianceLevel | null {
  return progress.percent != null ? complianceLevel(progress.percent) : null
}
