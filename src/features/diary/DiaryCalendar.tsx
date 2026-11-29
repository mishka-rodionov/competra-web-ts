import { useMemo } from 'react'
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
import type { Workout } from '../../types/workout'
import { WEEKDAY_SHORT, dayTitle, formatKm, formatTotalDuration, monthTitle, shortRangeTitle, totalsSummaryText } from './diaryFormat'
import { sportTypeShortLabel } from './labels'
import { SportMark, WorkoutCard } from './WorkoutCard'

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
  onAddOnDay: (date: LocalDate, status: 'PLANNED' | 'COMPLETED') => void
}

/** Короткая строка тренировки для широкой ячейки: «Бег 10,0 км» или «Лыжи 1 ч 30 мин». */
function workoutLine(w: Workout): string {
  const value = w.distanceMeters ? formatKm(w.distanceMeters) : w.durationSeconds ? formatTotalDuration(w.durationSeconds) : ''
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
}: Props) {
  const byDay = useMemo(() => workoutsByDay(workouts), [workouts])
  const startsByDay = useMemo(() => {
    const result = new Map<LocalDate, OrienteeringCompetition[]>()
    for (const s of starts) {
      for (const day of competitionDays(s.competition.startDate, s.competition.endDate, s.competition.timeZoneId)) {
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
  const dayWorkouts = byDay.get(selectedDate) ?? []
  const dayStarts = startsByDay.get(selectedDate) ?? []
  const isPast = selectedDate < todayDate

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Предыдущий месяц" onClick={() => onMonthChange(shiftMonth(month, -1))} className="rounded-md px-3 py-1 text-lg text-fg hover:bg-surface-variant">
          ‹
        </button>
        <h2 className="flex-1 text-center text-base font-medium text-fg">{monthTitle(month)}</h2>
        {month !== currentMonth && (
          <button type="button" onClick={() => onSelectDate(todayDate)} className="rounded-md px-2 py-1 text-sm text-primary">
            Сегодня
          </button>
        )}
        <button type="button" aria-label="Следующий месяц" onClick={() => onMonthChange(shiftMonth(month, 1))} className="rounded-md px-3 py-1 text-lg text-fg hover:bg-surface-variant">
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
          return [
            ...rangeDays(week).map((date) => {
              const items = byDay.get(date) ?? []
              const inMonth = date.slice(0, 7) === month
              const isSelected = date === selectedDate
              const isToday = date === todayDate
              const hasStart = (startsByDay.get(date) ?? []).length > 0
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => onSelectDate(date)}
                  className={[
                    'relative flex h-14 flex-col items-center rounded-md p-1 text-left md:h-24 md:items-stretch',
                    inMonth ? '' : 'opacity-40',
                    isSelected ? 'bg-primary-container text-on-primary-container' : 'hover:bg-surface-variant',
                    isToday ? 'ring-2 ring-primary ring-inset' : '',
                  ].join(' ')}
                >
                  <span className={`text-sm ${isToday ? 'font-bold' : ''} md:text-xs`}>{Number(date.slice(8))}</span>
                  {hasStart && (
                    <span className="absolute top-0.5 right-1 text-xs text-error" title="Старт">
                      ⚑
                    </span>
                  )}
                  {items.length > 0 && (
                    <>
                      <span className="mt-auto flex items-center gap-0.5 pb-1 md:hidden">
                        {items.slice(0, MAX_MARKS).map((w) => (
                          <SportMark key={w.id} sportType={w.sportType} planned={w.status === 'PLANNED'} size={7} />
                        ))}
                        {items.length > MAX_MARKS && <span className="text-[10px] text-on-surface-variant">+{items.length - MAX_MARKS}</span>}
                      </span>
                      <span className="mt-1 hidden flex-col gap-0.5 md:flex">
                        {items.slice(0, MAX_MARKS).map((w) => (
                          <span key={w.id} className="flex items-center gap-1 truncate text-[11px] leading-tight">
                            <SportMark sportType={w.sportType} planned={w.status === 'PLANNED'} size={6} />
                            <span className="truncate">{workoutLine(w)}</span>
                          </span>
                        ))}
                        {items.length > MAX_MARKS && <span className="text-[10px] text-on-surface-variant">+{items.length - MAX_MARKS}</span>}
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
                  {weekTotals.durationSeconds > 0 && <span>{formatTotalDuration(weekTotals.durationSeconds)}</span>}
                  {weekTotals.distanceMeters > 0 && <span>{formatKm(weekTotals.distanceMeters)}</span>}
                </>
              ) : (
                <span>—</span>
              )}
            </div>,
          ]
        })}
      </div>

      <div>
        <div className="text-sm font-medium text-fg">Неделя {shortRangeTitle(selectedWeek, currentYear)}</div>
        <div className="text-sm text-on-surface-variant">{totalsSummaryText(selectedWeekTotals)}</div>
      </div>

      <h3 className="text-base font-medium text-fg">{dayTitle(selectedDate, todayDate)}</h3>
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
      {dayWorkouts.length === 0 && dayStarts.length === 0 && isPast && (
        <span className="text-sm text-on-surface-variant">В этот день тренировок нет</span>
      )}
      <button
        type="button"
        onClick={() => onAddOnDay(selectedDate, isPast ? 'COMPLETED' : 'PLANNED')}
        className="rounded-md border border-outline px-3 py-2 text-sm text-fg"
      >
        + {isPast ? 'Добавить тренировку за этот день' : 'Запланировать на этот день'}
      </button>
    </div>
  )
}
