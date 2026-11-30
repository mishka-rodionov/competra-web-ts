/** Результат пользователя на соревновании Competra (`GET /diary/race-results`, этап 3в). */
export interface RaceResult {
  competitionId: string
  competitionTitle: string
  /** День старта `YYYY-MM-DD` в поясе соревнования. */
  date: string
  participantId: string
  groupName: string
  /** FINISHED / OVERTIME / DNF / DSQ / DNS; null — результата нет. */
  status: string | null
  rank: number | null
  rankedCount: number
  timeSeconds: number | null
  gapSeconds: number | null
  totalScore: number | null
  /** «3 место из 27 · 42:15 · +3:40 · М21». */
  resultLine: string
  resultUrl: string
}
