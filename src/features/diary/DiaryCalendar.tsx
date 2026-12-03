import { useMemo, useState } from 'react'
import {
  competitionDays,
  inRange,
  monthGrid,
  rangeDays,
  totalsOf,
  weekOf,
  workoutsByDay,
  workoutsIn,
  type LocalDate,
} from '../../lib/diaryStats'
import type { OrienteeringCompetition } from '../../types/competition'
import type { PlannedSession } from '../../types/plannedSession'
import type { Workout } from '../../types/workout'
import { linkedWorkouts, plannedSessionStatus, plannedSessionsByDay, planProgress } from '../../lib/diaryPlan'
import {
  WEEKDAY_SHORT,
  dayTitle,
  formatKm,
  formatTotalDuration,
  monthTitle,
  plannedTitle,
  shortRangeTitle,
  totalsSummaryText,
} from './diaryFormat'
import { sportTypeShortLabel } from './labels'
import { PlannedMark, PlannedSessionCard } from './PlanViews'
import { SportMark, WorkoutCard } from './WorkoutCard'
import { WeekPlanLines } from './WeekPlanLines'
import { ComplianceStrip } from './ComplianceViews'
import { complianceColor } from './complianceFormat'
import { complianceOf, progressComplianceLevel, type PlanCompliance } from '../../lib/planCompliance'
import { WeekPlanDialogs } from './WeekPlanDialogs'
import { useTrainingBlocks } from './hooks'
import { ZoneTargetBars } from './ZonesViews'
import { useUserProfile } from '../profile/hooks'
import { weekZoneComparison } from '../../lib/diaryZones'
import { heartRateZones } from '../../lib/heartRate'

const MAX_MARKS = 3

function shiftMonth(month: string, steps: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + steps, 1))
  return d.toISOString().slice(0, 7)
}

interface Props {
  workouts: Workout[]
  starts: OrienteeringCompetition[]
  todayDate: LocalDate
  month: string
  selectedDate: LocalDate
  onMonthChange: (month: string) => void
  onSelectDate: (date: LocalDate) => void
  onOpenWorkout: (id: number) => void
  onOpenStart: (competitionId: string) => void
  /** «Запланировать на этот день» (isPast = false) / «Добавить тренировку за этот день» (isPast = true). */
  onAddOnDay: (date: LocalDate, isPast: boolean) => void
  plannedSessions: PlannedSession[]
  onOpenPlanned: (id: number) => void
  onRecordPlanned: (id: number) => void
}

/** Короткая строка тренировки для широкой ячейки: «Бег 10,0 км» или «Лыжи 1 ч 30 мин». */
function workoutLine(w: Workout): string {
  const value = w.distanceMeters
    ? formatKm(w.distanceMeters)
    : w.durationSeconds
      ? formatTotalDuration(w.durationSeconds)
      : ''
  return `${sportTypeShortLabel(w.sportType)}${value ? ` ${value}` : ''}`
}

/**
 * Месячный календарь дневника. На широком экране у сетки восьмая колонка — итог каждой недели, а в
 * ячейках — короткие строки «Бег 10 км»; на телефоне — метки и итог только выбранной недели.
 */
export function DiaryCalendar({
  workouts,
  starts,
  todayDate,
  month,
  selectedDate,
  onMonthChange,
  onSelectDate,
  onOpenWorkout,
  onOpenStart,
  onAddOnDay,
  plannedSessions,
  onOpenPlanned,
  onRecordPlanned,
}: Props) {
  const [weekMenu, setWeekMenu] = useState<string | null>(null)
  const byDay = useMemo(() => workoutsByDay(workouts), [workouts])
  const { data: blocks } = useTrainingBlocks()
  const { data: profile } = useUserProfile()
  const zones = useMemo(
    () => heartRateZones(profile?.maxHeartRate, profile?.restingHeartRate, profile?.birthDate),
    [profile?.maxHeartRate, profile?.restingHeartRate, profile?.birthDate],
  )
  const plannedByDay = useMemo(() => plannedSessionsByDay(plannedSessions), [plannedSessions])
  const linked = useMemo(() => linkedWorkouts(workouts), [workouts])
  // Выполненная плановая видна закрашенной меткой своей тренировки — контур не дублируем.
  const openPlannedOn = (date: LocalDate) =>
    (plannedByDay.get(date) ?? [])
      .map((s) => ({ s, status: plannedSessionStatus(s, linked.get(s.id), todayDate) }))
      .filter((x) => x.status !== 'DONE')
  // Выполнение плановых дня с долей (этап 4д) — полоска под числом дня.
  const complianceOn = (date: LocalDate): PlanCompliance[] =>
    (plannedByDay.get(date) ?? [])
      .map((s) => complianceOf(s, linked.get(s.id), todayDate))
      .filter((c): c is PlanCompliance => c != null && c.percent != null)
  const startsByDay = useMemo(() => {
    const result = new Map<LocalDate, OrienteeringCompetition[]>()
    for (const s of starts) {
      for (const day of competitionDays(
        s.competition.startDate,
        s.competition.endDate,
        s.competition.timeZoneId,
      )) {
        result.set(day, [...(result.get(day) ?? []), s])
      }
    }
    return result
  }, [starts])
  const weeks = monthGrid(month)
  const currentMonth = todayDate.slice(0, 7)
  const currentYear = Number(todayDate.slice(0, 4))
  const selectedWeek = weekOf(selectedDate)
  const selectedWeekTotals = totalsOf(workoutsIn(workouts, selectedWeek))
  // Интенсивность недели против цели блока (этап 4е) — у начавшихся недель внутри блока с целью.
  const selectedWeekZones =
    selectedWeek.start <= todayDate ? weekZoneComparison(selectedWeek, blocks ?? [], workouts, zones) : null
  const dayWorkouts = byDay.get(selectedDate) ?? []
  const dayStarts = startsByDay.get(selectedDate) ?? []
  const dayPlanned = plannedByDay.get(selectedDate) ?? []
  const isPast = selectedDate < todayDate

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Предыдущий месяц"
          onClick={() => onMonthChange(shiftMonth(month, -1))}
          className="rounded-md px-3 py-1 text-lg text-fg hover:bg-surface-variant"
        >
          ‹
        </button>
        <h2 className="flex-1 text-center text-base font-medium text-fg">{monthTitle(month)}</h2>
        {month !== currentMonth && (
          <button
            type="button"
            onClick={() => onSelectDate(todayDate)}
            className="rounded-md px-2 py-1 text-sm text-primary"
          >
            Сегодня
          </button>
        )}
        <button
          type="button"
          aria-label="Следующий месяц"
          onClick={() => onMonthChange(shiftMonth(month, 1))}
          className="rounded-md px-3 py-1 text-lg text-fg hover:bg-surface-variant"
        >
          ›
        </button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 md:grid-cols-8">
        {WEEKDAY_SHORT.map((d) => (
          <div key={d} className="text-center text-xs text-on-surface-variant">
            {d}
          </div>
        ))}
        <div className="hidden text-center text-xs text-on-surface-variant md:block">Неделя</div>

        {weeks.map((week) => {
          const weekTotals = totalsOf(workoutsIn(workouts, week))
          const weekPlan = planProgress(plannedSessions, workouts, week)
          const weekLevel = progressComplianceLevel(weekPlan)
          const weekPercent =
            weekPlan.percent != null ? (
              <>
                {' · '}
                <span
                  className="font-medium whitespace-nowrap"
                  style={weekLevel ? { color: complianceColor(weekLevel) ?? undefined } : undefined}
                >
                  {weekPlan.percent} %
                </span>
              </>
            ) : null
          return [
            ...rangeDays(week).map((date) => {
              const items = byDay.get(date) ?? []
              const planned = openPlannedOn(date)
              const marks = items.length + planned.length
              const inMonth = date.slice(0, 7) === month
              const isSelected = date === selectedDate
              const isToday = date === todayDate
              const hasStart = (startsByDay.get(date) ?? []).length > 0
              const compliance = complianceOn(date)
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => onSelectDate(date)}
                  className={[
                    'relative flex h-14 flex-col items-center rounded-md p-1 text-left md:h-24 md:items-stretch',
                    inMonth ? '' : 'opacity-40',
                    isSelected
                      ? 'bg-primary-container text-on-primary-container'
                      : 'hover:bg-surface-variant',
                    isToday ? 'ring-2 ring-primary ring-inset' : '',
                  ].join(' ')}
                >
                  <span className={`text-sm ${isToday ? 'font-bold' : ''} md:text-xs`}>
                    {Number(date.slice(8))}
                  </span>
                  {compliance.length > 0 && (
                    <span className="mt-0.5 flex w-[22px] flex-col gap-0.5 md:w-full md:flex-row md:items-center md:gap-1">
                      <ComplianceStrip items={compliance} className="w-full md:w-8 md:shrink-0" />
                      <span className="hidden truncate text-[10px] leading-none md:inline">
                        {compliance.map((c, i) => (
                          <span key={i} style={{ color: complianceColor(c.level) ?? undefined }}>
                            {i > 0 ? ' · ' : ''}
                            {c.percent} %
                          </span>
                        ))}
                      </span>
                    </span>
                  )}
                  {hasStart && (
                    <span className="absolute top-0.5 right-1 text-xs text-error" title="Старт">
                      ⚑
                    </span>
                  )}
                  {marks > 0 && (
                    <>
                      <span className="mt-auto flex items-center gap-0.5 pb-1 md:hidden">
                        {items.slice(0, MAX_MARKS).map((w) => (
                          <SportMark
                            key={w.id}
                            sportType={w.sportType}
                            planned={w.status === 'PLANNED'}
                            size={7}
                          />
                        ))}
                        {planned.slice(0, Math.max(0, MAX_MARKS - items.length)).map(({ s, status }) => (
                          <PlannedMark key={`p${s.id}`} session={s} status={status} size={7} />
                        ))}
                        {marks > MAX_MARKS && (
                          <span className="text-[10px] text-on-surface-variant">+{marks - MAX_MARKS}</span>
                        )}
                      </span>
                      <span className="mt-1 hidden flex-col gap-0.5 md:flex">
                        {items.slice(0, MAX_MARKS).map((w) => (
                          <span
                            key={w.id}
                            className="flex items-center gap-1 truncate text-[11px] leading-tight"
                          >
                            <SportMark sportType={w.sportType} planned={w.status === 'PLANNED'} size={6} />
                            <span className="truncate">{workoutLine(w)}</span>
                          </span>
                        ))}
                        {planned.slice(0, Math.max(0, MAX_MARKS - items.length)).map(({ s, status }) => (
                          <span
                            key={`p${s.id}`}
                            className={`flex items-center gap-1 truncate text-[11px] leading-tight ${status === 'MISSED' ? 'text-on-surface-variant line-through' : ''}`}
                          >
                            <PlannedMark session={s} status={status} size={6} />
                            <span className="truncate">{plannedTitle(s)}</span>
                          </span>
                        ))}
                        {marks > MAX_MARKS && (
                          <span className="text-[10px] text-on-surface-variant">+{marks - MAX_MARKS}</span>
                        )}
                      </span>
                    </>
                  )}
                </button>
              )
            }),
            <div
              key={`total-${week.start}`}
              className={`hidden flex-col justify-center rounded-md bg-surface-variant p-1 text-[11px] leading-tight text-on-surface-variant md:flex ${inRange(selectedDate, week) ? 'ring-1 ring-outline' : ''}`}
            >
              {weekTotals.workoutsCount > 0 ? (
                <>
                  <span className="font-medium text-fg">{weekTotals.workoutsCount} тр.</span>
                  {weekTotals.durationSeconds > 0 && (
                    <span>{formatTotalDuration(weekTotals.durationSeconds)}</span>
                  )}
                  {weekTotals.distanceMeters > 0 && <span>{formatKm(weekTotals.distanceMeters)}</span>}
                  {weekPlan.plannedCount > 0 && (
                    <span>
                      план {weekPlan.doneCount}/{weekPlan.plannedCount}
                      {weekPercent}
                    </span>
                  )}
                </>
              ) : weekPlan.plannedCount > 0 ? (
                <span>план 0/{weekPlan.plannedCount}</span>
              ) : (
                <span>—</span>
              )}
            </div>,
          ]
        })}
      </div>

      <div>
        <div className="flex items-center gap-2">
          <div className="text-sm font-medium text-fg">Неделя {shortRangeTitle(selectedWeek, currentYear)}</div>
          {/* Копирование недели и шаблоны (этап 3д). */}
          <button type="button" className="text-sm text-primary" onClick={() => setWeekMenu(selectedWeek.start)}>
            Неделя…
          </button>
        </div>
        {weekMenu && (
          <WeekPlanDialogs
            monday={weekMenu}
            sessions={plannedSessions}
            workouts={workouts}
            onClose={() => setWeekMenu(null)}
          />
        )}
        <div className="text-sm text-on-surface-variant">{totalsSummaryText(selectedWeekTotals)}</div>
        <div className="text-sm text-on-surface-variant">
          <WeekPlanLines sessions={plannedSessions} workouts={workouts} week={selectedWeek} />
        </div>
        {selectedWeekZones && (
          <div className="mt-2 flex flex-col gap-1">
            <div className="text-sm font-medium text-fg">Интенсивность против цели блока</div>
            <ZoneTargetBars comparison={selectedWeekZones} />
          </div>
        )}
      </div>

      <h3 className="text-base font-medium text-fg">{dayTitle(selectedDate, todayDate)}</h3>
      {dayPlanned.map((s) => (
        <PlannedSessionCard
          key={`p${s.id}`}
          session={s}
          status={plannedSessionStatus(s, linked.get(s.id), todayDate)}
          linked={linked.get(s.id)}
          onOpen={() => onOpenPlanned(s.id)}
          onRecord={() => onRecordPlanned(s.id)}
        />
      ))}
      {dayWorkouts.map((w) => (
        <WorkoutCard key={w.id} workout={w} onClick={() => onOpenWorkout(w.id)} />
      ))}
      {dayStarts.map((s) => (
        <button
          key={s.competitionId}
          type="button"
          onClick={() => onOpenStart(s.competitionId)}
          className="flex items-center gap-3 rounded-lg bg-secondary-container p-4 text-left text-on-secondary-container"
        >
          <span className="text-lg text-error">⚑</span>
          <span className="flex flex-col">
            <span className="text-base font-medium">{s.competition.title}</span>
            {s.competition.address && <span className="text-sm opacity-80">{s.competition.address}</span>}
          </span>
        </button>
      ))}
      {dayWorkouts.length === 0 && dayStarts.length === 0 && dayPlanned.length === 0 && isPast && (
        <span className="text-sm text-on-surface-variant">В этот день тренировок нет</span>
      )}
      <button
        type="button"
        onClick={() => onAddOnDay(selectedDate, isPast)}
        className="rounded-md border border-outline px-3 py-2 text-sm text-fg"
      >
        + {isPast ? 'Добавить тренировку за этот день' : 'Запланировать на этот день'}
      </button>
    </div>
  )
}
