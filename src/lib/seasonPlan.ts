/**
 * Сезон, блоки и годовой график — порт `domain/diary/season/SeasonPlanning.kt` из competra-android (спека
 * `training-plan-stages-3-4.md`, раздел 3).
 */
import type { LocalDate } from './diaryStats.ts'

/** Сезон по умолчанию: с 1 ноября по 31 октября, в который попадает [today]; название — по году окончания. */
export function defaultSeason(today: LocalDate): { title: string; startDate: LocalDate; endDate: LocalDate } {
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const startYear = month >= 11 ? year : year - 1
  return { title: `Сезон ${startYear + 1}`, startDate: `${startYear}-11-01`, endDate: `${startYear + 1}-10-31` }
}

/** Блок — от 1 до 8 целых недель. */
export const BLOCK_WEEKS = [1, 2, 3, 4, 5, 6, 7, 8]

export const PHASES = ['BASE', 'BUILD', 'PEAK', 'RACE', 'RECOVERY', 'TRANSITION'] as const

function shift(date: LocalDate, days: number): LocalDate {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Понедельник недели дня. */
export function mondayOf(date: LocalDate): LocalDate {
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay() || 7
  return shift(date, 1 - dow)
}

/** Воскресенье недели [monday] через [weeks] недель. */
export function blockEnd(monday: LocalDate, weeks: number): LocalDate {
  return shift(monday, weeks * 7 - 1)
}

export interface BlockLike {
  id: number
  startDate: LocalDate
  endDate: LocalDate
  phase: string
  targetWeeklyDurationSeconds: number | null
}

export function blockWeeksCount(b: Pick<BlockLike, 'startDate' | 'endDate'>): number {
  return Math.round((Date.parse(b.endDate) - Date.parse(b.startDate)) / 86_400_000 + 1) / 7
}

export function overlaps(a: Pick<BlockLike, 'startDate' | 'endDate'>, b: Pick<BlockLike, 'startDate' | 'endDate'>): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate
}

/** Id блоков, пересекающихся с другим блоком. */
export function overlappingBlockIds(blocks: BlockLike[]): Set<number> {
  return new Set(blocks.filter((a) => blocks.some((b) => b.id !== a.id && overlaps(a, b))).map((b) => b.id))
}

export interface SeasonWeek<B extends BlockLike = BlockLike, P = unknown> {
  monday: LocalDate
  factBySport: Record<string, number>
  factSeconds: number
  planSeconds: number
  block: B | null
  races: P[]
  ctl: number | null
  illnessSkips: number
}

/** Понедельники недель сезона (не больше 53). */
export function seasonMondays(season: { startDate: LocalDate; endDate: LocalDate }): LocalDate[] {
  const out: LocalDate[] = []
  for (let m = mondayOf(season.startDate); m <= season.endDate && out.length < 53; m = shift(m, 7)) out.push(m)
  return out
}

/** Недели годового графика: факт по видам спорта, план, блок, старты, фитнес понедельника. */
export function seasonWeeks<
  B extends BlockLike,
  P extends {
    plannedDate: LocalDate
    workoutType: string
    targetDurationSeconds: number | null
    isDeleted?: boolean
    skipReason?: string | null
    id: number
  },
>(
  season: { startDate: LocalDate; endDate: LocalDate },
  workouts: { sportType: string; durationSeconds: number | null; day: LocalDate | null }[],
  plan: P[],
  blocks: B[],
  ctlByDay: Map<LocalDate, number>,
  linkedPlanIds: Set<number> = new Set(),
): SeasonWeek<B, P>[] {
  return seasonMondays(season).map((monday) => {
    const sunday = shift(monday, 6)
    const factBySport: Record<string, number> = {}
    for (const w of workouts) {
      if (!w.day || w.day < monday || w.day > sunday || !w.durationSeconds) continue
      factBySport[w.sportType] = (factBySport[w.sportType] ?? 0) + w.durationSeconds
    }
    const weekPlan = plan.filter((p) => !p.isDeleted && p.plannedDate >= monday && p.plannedDate <= sunday)
    return {
      monday,
      factBySport,
      factSeconds: Object.values(factBySport).reduce((a, b) => a + b, 0),
      planSeconds: weekPlan.reduce((sum, p) => sum + (p.targetDurationSeconds ?? 0), 0),
      block: blocks.find((b) => monday >= b.startDate && monday <= b.endDate) ?? null,
      races: weekPlan.filter((p) => p.workoutType === 'RACE'),
      ctl: ctlByDay.get(monday) ?? null,
      illnessSkips: weekPlan.filter((p) => p.skipReason === 'ILLNESS' && !linkedPlanIds.has(p.id)).length,
    }
  })
}

/** Итог блока на [today]: недели начались, факт, цель, процент. */
export function blockProgress(block: BlockLike, weeks: SeasonWeek[], today: LocalDate) {
  const passed = weeks.filter((w) => w.monday >= block.startDate && w.monday <= block.endDate && w.monday <= today)
  const done = passed.reduce((sum, w) => sum + w.factSeconds, 0)
  const target = block.targetWeeklyDurationSeconds != null ? block.targetWeeklyDurationSeconds * passed.length : null
  return {
    weeksPassed: passed.length,
    weeksCount: blockWeeksCount(block),
    doneSeconds: done,
    targetSeconds: target,
    percent: target && target > 0 ? Math.round((done * 100) / target) : null,
  }
}
