/**
 * План и факт тренировочного дневника — порт `domain/diary/plan/PlanAndFact.kt` из competra-android.
 * Общие тестовые примеры — `scripts/diary-load-fixtures.json` (копия `domain/src/test/resources/diary/
 * load-fixtures.json`), проверка — `pnpm check:diary-load`.
 */
import {
  addDays,
  inRange,
  isCountedInStats,
  workoutLocalDate,
  type LocalDate,
  type LocalDateRange,
  type StatsWorkout,
} from './diaryStats.ts'

/** Поля плановой, нужные расчёту (подходит и `PlannedSession` из API, и пример из фикстуры). */
export interface PlanSession {
  id: number
  plannedDate: LocalDate
  sportType: string
  workoutType: string
  targetDurationSeconds: number | null
  targetDistanceMeters: number | null
  sortOrder: number
  isDeleted: boolean
  /** Причина пропуска (этап 3г): ILLNESS / INJURY / FATIGUE / WEATHER / WORK / FAMILY / OTHER. */
  skipReason?: string | null
}

export type PlannedSessionStatus = 'DONE' | 'MISSED' | 'TODAY' | 'UPCOMING' | 'SKIPPED'

function isDone(w: StatsWorkout): boolean {
  return w.status === 'COMPLETED' && !w.isDeleted
}

/**
 * Статус плановой: привязана выполненная — DONE; есть причина пропуска — SKIPPED (этап 3г); день прошёл — MISSED;
 * иначе TODAY / UPCOMING.
 */
export function plannedSessionStatus(
  session: PlanSession,
  linked: StatsWorkout | null | undefined,
  todayDate: LocalDate,
): PlannedSessionStatus {
  if (linked && isDone(linked)) return 'DONE'
  if (session.skipReason) return 'SKIPPED'
  if (session.plannedDate < todayDate) return 'MISSED'
  if (session.plannedDate === todayDate) return 'TODAY'
  return 'UPCOMING'
}

/** Плановая → привязанная выполненная тренировка (удалённые и идущие не считаются; при двух — поздняя). */
export function linkedWorkouts<W extends StatsWorkout>(workouts: W[]): Map<number, W> {
  const map = new Map<number, W>()
  ;[...workouts]
    .filter((w) => w.plannedSessionId != null && isDone(w))
    .sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0))
    .forEach((w) => map.set(w.plannedSessionId as number, w))
  return map
}

function bySortOrder(a: PlanSession, b: PlanSession): number {
  return a.sortOrder - b.sortOrder || a.id - b.id
}

/** Плановые по дням (не удалённые), в дне — по sortOrder. */
export function plannedSessionsByDay<S extends PlanSession>(sessions: S[]): Map<LocalDate, S[]> {
  const map = new Map<LocalDate, S[]>()
  for (const s of sessions.filter((x) => !x.isDeleted)) {
    const list = map.get(s.plannedDate) ?? []
    list.push(s)
    map.set(s.plannedDate, list)
  }
  for (const list of map.values()) list.sort(bySortOrder)
  return map
}

/** План и факт за отрезок: «План 6 ч · сделано 4 ч 40 мин (78 %) · 4 из 5». */
export interface PlanProgress {
  plannedCount: number
  doneCount: number
  /** Сумма целевых длительностей (плановые без цели не входят). */
  plannedDurationSeconds: number
  /** Длительность **всех** выполненных тренировок отрезка — и по плану, и сверх него. */
  doneDurationSeconds: number
  /** done / planned, %, `Math.round`; `null` — в плане нет длительностей. */
  percent: number | null
  /** Пропущенные с причиной (без привязанной тренировки) по причинам — «4 из 5 (1 — болезнь)». */
  skippedByReason: Record<string, number>
}

export function planProgress(
  sessions: PlanSession[],
  workouts: StatsWorkout[],
  range: LocalDateRange,
  timeZone?: string,
): PlanProgress {
  const planned = sessions.filter((s) => !s.isDeleted && inRange(s.plannedDate, range))
  const linked = linkedWorkouts(workouts)
  const plannedDuration = planned.reduce((sum, s) => sum + (s.targetDurationSeconds ?? 0), 0)
  const doneDuration = workouts
    .filter((w) => {
      if (!isCountedInStats(w)) return false
      const d = workoutLocalDate(w, timeZone)
      return d != null && inRange(d, range)
    })
    .reduce((sum, w) => sum + (w.durationSeconds ?? 0), 0)
  return {
    plannedCount: planned.length,
    doneCount: planned.filter((s) => linked.has(s.id)).length,
    plannedDurationSeconds: plannedDuration,
    doneDurationSeconds: doneDuration,
    percent: plannedDuration > 0 ? Math.round((doneDuration * 100) / plannedDuration) : null,
    skippedByReason: countSkips(planned.filter((s) => !linked.has(s.id))),
  }
}

function countSkips(sessions: PlanSession[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of sessions) if (s.skipReason) out[s.skipReason] = (out[s.skipReason] ?? 0) + 1
  return out
}

/** Вопрос после сохранения: плановые того же вида на день тренировки, ещё не выполненные. */
export function planPromptCandidates<S extends PlanSession>(
  workout: StatsWorkout,
  sessions: S[],
  workouts: StatsWorkout[],
  timeZone?: string,
): S[] {
  if (workout.plannedSessionId != null) return []
  const day = workoutLocalDate(workout, timeZone)
  if (day == null) return []
  const linked = linkedWorkouts(workouts.filter((w) => w.id !== workout.id))
  return sessions
    .filter(
      (s) => !s.isDeleted && s.plannedDate === day && s.sportType === workout.sportType && !linked.has(s.id),
    )
    .sort(bySortOrder)
}

/** «Привязать к плану»: день тренировки ±1 день, любой вид, не выполненные другой тренировкой. */
export function linkCandidates<S extends PlanSession>(
  workout: StatsWorkout,
  sessions: S[],
  workouts: StatsWorkout[],
  timeZone?: string,
): S[] {
  const day = workoutLocalDate(workout, timeZone)
  if (day == null) return []
  const window: LocalDateRange = { start: addDays(day, -1), end: addDays(day, 1) }
  const linked = linkedWorkouts(workouts.filter((w) => w.id !== workout.id))
  const key = (s: S): [number, number, string, number, number] => [
    s.plannedDate === day ? 0 : 1,
    s.sportType === workout.sportType ? 0 : 1,
    s.plannedDate,
    s.sortOrder,
    s.id,
  ]
  return sessions
    .filter(
      (s) =>
        !s.isDeleted &&
        inRange(s.plannedDate, window) &&
        !linked.has(s.id) &&
        s.id !== workout.plannedSessionId,
    )
    .sort((a, b) => {
      const ka = key(a)
      const kb = key(b)
      for (let i = 0; i < ka.length; i++) {
        if (ka[i] < kb[i]) return -1
        if (ka[i] > kb[i]) return 1
      }
      return 0
    })
}

/** Плановые на сегодня и позже, ещё не выполненные — «Запланировано» в списке, ближайшие первыми. */
export function upcomingPlannedSessions<S extends PlanSession>(
  sessions: S[],
  workouts: StatsWorkout[],
  todayDate: LocalDate,
): S[] {
  const linked = linkedWorkouts(workouts)
  return sessions
    .filter((s) => !s.isDeleted && s.plannedDate >= todayDate && !linked.has(s.id))
    .sort((a, b) =>
      a.plannedDate < b.plannedDate ? -1 : a.plannedDate > b.plannedDate ? 1 : bySortOrder(a, b),
    )
}
