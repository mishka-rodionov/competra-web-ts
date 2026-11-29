import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useIsLoggedIn } from '../auth/useIsLoggedIn'
import { EmptyState } from '../components/EmptyState'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import { AuthFlow } from '../features/auth/AuthFlow'
import { DiaryCalendar } from '../features/diary/DiaryCalendar'
import { shortRangeTitle, totalsSummaryText } from '../features/diary/diaryFormat'
import { useRegisteredStarts, useWorkouts } from '../features/diary/hooks'
import { WorkoutCard } from '../features/diary/WorkoutCard'
import { analytics } from '../lib/analytics/analytics'
import { AnalyticsEvents } from '../lib/analytics/events'
import { groupByWeeks, today, type LocalDate } from '../lib/diaryStats'
import type { Workout } from '../types/workout'

type ViewMode = 'list' | 'calendar'

/** Выбор «Список | Календарь» запоминается между визитами. */
const VIEW_MODE_KEY = 'diaryViewMode'

function loadViewMode(): ViewMode {
  try {
    return localStorage.getItem(VIEW_MODE_KEY) === 'calendar' ? 'calendar' : 'list'
  } catch {
    return 'list'
  }
}

export function DiaryPage() {
  const navigate = useNavigate()
  const isLoggedIn = useIsLoggedIn()
  const { data: workouts, isLoading, isError, error } = useWorkouts()
  const [viewMode, setViewMode] = useState<ViewMode>(loadViewMode)
  const todayDate = today()
  const [selectedDate, setSelectedDate] = useState<LocalDate>(todayDate)
  const [month, setMonth] = useState(todayDate.slice(0, 7))
  const { data: starts } = useRegisteredStarts()

  if (!isLoggedIn) {
    return <AuthFlow onLoginSuccess={() => {}} />
  }

  function changeViewMode(mode: ViewMode) {
    if (mode === viewMode) return
    setViewMode(mode)
    try {
      localStorage.setItem(VIEW_MODE_KEY, mode)
    } catch {
      // Приватный режим без localStorage — выбор просто не запомнится.
    }
    analytics.trackEvent(AnalyticsEvents.diaryViewModeChanged(mode))
    // Календарь — переключатель внутри /diary, поэтому экран шлётся при переключении, а не по маршруту.
    analytics.trackScreen(mode === 'calendar' ? 'diary_calendar' : 'diary_list', window.location.href, window.location.href)
  }

  function selectDate(date: LocalDate) {
    setSelectedDate(date)
    setMonth(date.slice(0, 7))
  }

  function showMonth(next: string) {
    setMonth(next)
    if (selectedDate.slice(0, 7) !== next) setSelectedDate(todayDate.slice(0, 7) === next ? todayDate : `${next}-01`)
  }

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex items-center justify-between gap-2 border-b border-outline-variant px-4 py-3">
        <h1 className="text-lg font-medium text-fg">Тренировочный дневник</h1>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => navigate('/diary/stats')} className="rounded-md border border-outline px-3 py-1.5 text-sm text-fg">
            Статистика
          </button>
          <button type="button" onClick={() => navigate('/diary/create')} className="rounded-md bg-primary px-3 py-1.5 text-sm text-on-primary">
            + Добавить вручную
          </button>
        </div>
      </header>

      <div className="px-4 pt-3">
        <div className="inline-flex overflow-hidden rounded-full border border-outline" role="tablist">
          {(
            [
              ['list', 'Список'],
              ['calendar', 'Календарь'],
            ] as [ViewMode, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={viewMode === mode}
              onClick={() => changeViewMode(mode)}
              className={`px-4 py-1.5 text-sm ${viewMode === mode ? 'bg-secondary-container text-on-secondary-container' : 'text-fg'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <Loading />
      ) : isError ? (
        <ErrorMessage message={(error as Error).message} />
      ) : viewMode === 'calendar' ? (
        <div className="p-4">
          <DiaryCalendar
            workouts={workouts ?? []}
            starts={starts ?? []}
            todayDate={todayDate}
            month={month}
            selectedDate={selectedDate}
            onMonthChange={showMonth}
            onSelectDate={selectDate}
            onOpenWorkout={(id) => navigate(`/diary/${id}`)}
            onOpenStart={(id) => navigate(`/competition/${id}`)}
            onAddOnDay={(date, status) => navigate(`/diary/create?date=${date}&status=${status}`)}
          />
        </div>
      ) : !workouts || workouts.length === 0 ? (
        <EmptyState text="Тренировок пока нет" />
      ) : (
        <WeeksList workouts={workouts} todayDate={todayDate} onOpen={(id) => navigate(`/diary/${id}`)} />
      )}
    </div>
  )
}

/** Список по неделям: «Запланировано» сверху, дальше недели с закреплённым заголовком и итогом. */
function WeeksList({ workouts, todayDate, onOpen }: { workouts: Workout[]; todayDate: LocalDate; onOpen: (id: number) => void }) {
  const groups = useMemo(() => groupByWeeks(workouts, todayDate), [workouts, todayDate])
  const currentYear = Number(todayDate.slice(0, 4))
  return (
    <div className="flex flex-col gap-2 p-4">
      {groups.upcoming.length > 0 && (
        <Group title="Запланировано" subtitle={null}>
          {groups.upcoming.map((w) => (
            <WorkoutCard key={w.id} workout={w} onClick={() => onOpen(w.id)} />
          ))}
        </Group>
      )}
      {groups.weeks.map((week) => (
        <Group key={week.range.start} title={shortRangeTitle(week.range, currentYear)} subtitle={totalsSummaryText(week.totals)}>
          {week.workouts.map((w) => (
            <WorkoutCard key={w.id} workout={w} onClick={() => onOpen(w.id)} />
          ))}
        </Group>
      ))}
      {groups.undated.length > 0 && (
        <Group title="Без даты" subtitle={null}>
          {groups.undated.map((w) => (
            <WorkoutCard key={w.id} workout={w} onClick={() => onOpen(w.id)} />
          ))}
        </Group>
      )}
    </div>
  )
}

function Group({ title, subtitle, children }: { title: string; subtitle: string | null; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="sticky top-0 z-10 bg-bg py-2">
        <div className="text-sm font-medium text-fg">{title}</div>
        {subtitle && <div className="text-sm text-on-surface-variant">{subtitle}</div>}
      </div>
      {children}
    </section>
  )
}
