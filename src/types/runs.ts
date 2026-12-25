/**
 * Заходы соревнования (лабиринт, docs/specs/labyrinth.md в competra-android) и сетка
 * «группа × заход → дистанция». Пустые списки — соревнование без заходов, всё как раньше.
 */
export interface CompetitionRun {
  /** Клиентский UUID — одинаковый на сервере и в клиентах. */
  id: string
  orderIndex: number
  title: string
  /** Зачётный: входит в итог. Незачётный — разминка. */
  counted: boolean
}

/** Клетка сетки: группа [groupId] в заходе [runId] бежит [distanceId] (серверные id). */
export interface RunGroupDistance {
  runId: string
  groupId: number
  distanceId: number
}

export interface CompetitionRuns {
  runs: CompetitionRun[]
  groupDistances: RunGroupDistance[]
}

export interface SaveCompetitionRunsRequest extends CompetitionRuns {
  competitionId: string
}

/** Дисциплина соревнования. */
export const DISCIPLINE_CLASSIC = 'CLASSIC'
export const DISCIPLINE_LABYRINTH = 'LABYRINTH'

/** Что делать с ошибкой отметки (пропуск или КП не по порядку). */
export const MISPUNCH_DISQUALIFY = 'DISQUALIFY'
export const MISPUNCH_PENALTY = 'PENALTY'

/** Штраф за ошибку у пресета «Лабиринт», секунд. */
export const LABYRINTH_DEFAULT_PENALTY_SECONDS = 30
/** Сколько заходов создаётся у нового лабиринта. */
export const LABYRINTH_DEFAULT_RUNS = 2
