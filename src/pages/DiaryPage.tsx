import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useIsLoggedIn } from '../auth/useIsLoggedIn'
import { EmptyState } from '../components/EmptyState'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import { AuthFlow } from '../features/auth/AuthFlow'
import { DiaryCalendar } from '../features/diary/DiaryCalendar'
import { shortRangeTitle, totalsSummaryText } from '../features/diary/diaryFormat'
import { usePlannedSessions, useRegisteredStarts, useWorkouts } from '../features/diary/hooks'
import { PlannedSessionCard } from '../features/diary/PlanViews'
import { RaceRpePrompt } from '../features/diary/RaceRpePrompt'
import { FormCard } from '../features/diary/FormCard'
import { WorkoutCard } from '../features/diary/WorkoutCard'
import { linkedWorkouts, plannedSessionStatus, upcomingPlannedSessions } from '../lib/diaryPlan'
import { WeekPlanLines } from '../features/diary/WeekPlanLines'
import type { PlannedSession } from '../types/plannedSession'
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
  // «В календаре» из годового графика: /diary?date=YYYY-MM-DD открывает календарь на этой неделе.
  const [searchParams] = useSearchParams()
  const dateParam = searchParams.get('date')
  const initialDate = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : null
  const [viewMode, setViewMode] = useState<ViewMode>(() => (initialDate ? 'calendar' : loadViewMode()))
  const todayDate = today()
  const [selectedDate, setSelectedDate] = useState<LocalDate>(initialDate ?? todayDate)
  const [month, setMonth] = useState((initialDate ?? todayDate).slice(0, 7))
  const { data: starts } = useRegisteredStarts()
  const { data: plannedSessions } = usePlannedSessions()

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
    analytics.trackScreen(
      mode === 'calendar' ? 'diary_calendar' : 'diary_list',
      window.location.href,
      window.location.href,
    )
  }

  function selectDate(date: LocalDate) {
    setSelectedDate(date)
    setMonth(date.slice(0, 7))
  }

  function showMonth(next: string) {
    setMonth(next)
    if (selectedDate.slice(0, 7) !== next)
      setSelectedDate(todayDate.slice(0, 7) === next ? todayDate : `${next}-01`)
  }

  return (
    <div className="flex min-h-full flex-col">
      {workouts && <RaceRpePrompt workouts={workouts} />}
      <header className="flex items-center justify-between gap-2 border-b border-outline-variant px-4 py-3">
        <h1 className="text-lg font-medium text-fg">Тренировочный дневник</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/diary/season')}
            className="rounded-md border border-outline px-3 py-1.5 text-sm text-fg"
          >
            Сезон
          </button>
          <button
            type="button"
            onClick={() => navigate('/diary/form')}
            className="rounded-md border border-outline px-3 py-1.5 text-sm text-fg"
          >
            Форма
          </button>
          <button
            type="button"
            onClick={() => navigate('/diary/stats')}
            className="rounded-md border border-outline px-3 py-1.5 text-sm text-fg"
          >
            Статистика
          </button>
          <button
            type="button"
            onClick={() => navigate('/diary/devices')}
            className="rounded-md border border-outline px-3 py-1.5 text-sm text-fg"
          >
            Часы и сервисы
          </button>
          <button
            type="button"
            onClick={() => navigate('/diary/import')}
            className="rounded-md border border-outline px-3 py-1.5 text-sm text-fg"
          >
            Импорт из файла
          </button>
          <button
            type="button"
            onClick={() => navigate('/diary/create')}
            className="rounded-md bg-primary px-3 py-1.5 text-sm text-on-primary"
          >
            + Добавить вручную
          </button>
        </div>
      </header>

      {workouts && <FormCard workouts={workouts} onOpen={() => navigate('/diary/form')} />}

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
            // Сегодня и позже — плановая тренировка, прошедший день — выполненная.
            onAddOnDay={(date, isPast) =>
              navigate(
                isPast ? `/diary/create?date=${date}` : `/diary/plan/create?date=${date}&from=calendar`,
              )
            }
            plannedSessions={plannedSessions ?? []}
            onOpenPlanned={(id) => navigate(`/diary/plan/${id}/edit`)}
            onRecordPlanned={(id) => navigate(`/diary/create?plannedSessionId=${id}`)}
          />
        </div>
      ) : (!workouts || workouts.length === 0) && (plannedSessions ?? []).length === 0 ? (
        <div className="flex flex-col items-center gap-3 p-4">
          <EmptyState text="Тренировок пока нет" />
          <button
            type="button"
            onClick={() => navigate('/diary/plan/create')}
            className="rounded-md border border-outline px-3 py-2 text-sm text-fg"
          >
            + Запланировать тренировку
          </button>
        </div>
      ) : (
        <WeeksList
          workouts={workouts ?? []}
          sessions={plannedSessions ?? []}
          todayDate={todayDate}
          onOpen={(id) => navigate(`/diary/${id}`)}
          onOpenPlanned={(id) => navigate(`/diary/plan/${id}/edit`)}
          onRecordPlanned={(id) => navigate(`/diary/create?plannedSessionId=${id}`)}
          onAddPlanned={() => navigate('/diary/plan/create')}
        />
      )}
    </div>
  )
}

/** Список по неделям: «Запланировано» (плановые на сегодня и позже) сверху, дальше недели с итогом, планом и нагрузкой. */
function WeeksList({
  workouts,
  sessions,
  todayDate,
  onOpen,
  onOpenPlanned,
  onRecordPlanned,
  onAddPlanned,
}: {
  workouts: Workout[]
  sessions: PlannedSession[]
  todayDate: LocalDate
  onOpen: (id: number) => void
  onOpenPlanned: (id: number) => void
  onRecordPlanned: (id: number) => void
  onAddPlanned: () => void
}) {
  const groups = useMemo(() => groupByWeeks(workouts, todayDate), [workouts, todayDate])
  const upcoming = useMemo(
    () => upcomingPlannedSessions(sessions, workouts, todayDate),
    [sessions, workouts, todayDate],
  )
  const linked = useMemo(() => linkedWorkouts(workouts), [workouts])
  const currentYear = Number(todayDate.slice(0, 4))
  return (
    <div className="flex flex-col gap-2 p-4">
      <button
        type="button"
        onClick={onAddPlanned}
        className="self-start rounded-md border border-outline px-3 py-1.5 text-sm text-fg"
      >
        + Запланировать тренировку
      </button>
      {(upcoming.length > 0 || groups.upcoming.length > 0) && (
        <Group title="Запланировано" subtitle={null}>
          {upcoming.map((s) => (
            <PlannedSessionCard
              key={`p${s.id}`}
              session={s}
              status={plannedSessionStatus(s, linked.get(s.id), todayDate)}
              linked={linked.get(s.id)}
              onOpen={() => onOpenPlanned(s.id)}
              onRecord={() => onRecordPlanned(s.id)}
            />
          ))}
          {groups.upcoming.map((w) => (
            <WorkoutCard key={w.id} workout={w} onClick={() => onOpen(w.id)} />
          ))}
        </Group>
      )}
      {groups.weeks.map((week) => (
        <Group
          key={week.range.start}
          title={shortRangeTitle(week.range, currentYear)}
          subtitle={
            <>
              <div>{totalsSummaryText(week.totals)}</div>
              <WeekPlanLines sessions={sessions} workouts={workouts} week={week.range} />
            </>
          }
        >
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

function Group({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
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
