import { BarElement, Chart, type ChartDataset, type ChartOptions } from 'chart.js'
import { useEffect, useMemo, useState } from 'react'
import { Bar } from 'react-chartjs-2'
import { useNavigate } from 'react-router-dom'
import { useIsLoggedIn } from '../auth/useIsLoggedIn'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import { AuthFlow } from '../features/auth/AuthFlow'
import { FRESHNESS_COLORS, FRESHNESS_LABELS, freshnessText } from '../features/diary/formFormat'
import { usePlannedSessions, useSeasons, useWorkouts } from '../features/diary/hooks'
import { analytics } from '../lib/analytics/analytics'
import { AnalyticsEvents } from '../lib/analytics/events'
import { useChartColors, withAlpha } from '../lib/chartColors'
import '../lib/chartSetup'
import { addDays, today, type LocalDate } from '../lib/diaryStats'
import { defaultSeason } from '../lib/seasonPlan'
import {
  FORM_SETTLING_DAYS,
  forecast,
  formSnapshot,
  freshnessZone,
  isSettling,
  nextRace,
  roundHalfUp,
  type FormDay,
} from '../lib/trainingForm'

Chart.register(BarElement)

type Range = 'days90' | 'season'

function dayTitle(date: LocalDate): string {
  return new Date(`${date}T12:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
}

/**
 * «Форма» (`/diary/form`, этап 3б): фитнес (CTL), усталость (ATL), свежесть (TSB) по дневной sRPE за 90 дней или
 * сезон, прогноз к ближайшему старту по плану. Наведение — значения дня. Тот же расчёт, что на Android.
 */
export function DiaryFormPage() {
  const navigate = useNavigate()
  const isLoggedIn = useIsLoggedIn()
  const color = useChartColors()
  const { data: workouts, isLoading, isError, error } = useWorkouts()
  const { data: plan } = usePlannedSessions()
  const [range, setRange] = useState<Range>('days90')
  const todayDate = today()

  const { data: seasons } = useSeasons()
  const season = useMemo(
    () => seasons?.find((s) => s.startDate <= todayDate && s.endDate >= todayDate) ?? defaultSeason(todayDate),
    [seasons, todayDate],
  )
  const days =
    range === 'days90'
      ? 90
      : Math.max(7, Math.round((Date.parse(todayDate) - Date.parse(season.startDate)) / 86_400_000) + 1)

  const view = useMemo(() => {
    if (!workouts) return null
    const snapshot = formSnapshot(workouts, todayDate, days)
    const race = nextRace(plan ?? [], todayDate)
    const ahead = race
      ? forecast(
          snapshot.series,
          (plan ?? []).filter((p) => p.plannedDate > todayDate),
          race.plannedDate,
          snapshot.calibration,
        )
      : []
    return { ...snapshot, race, ahead }
  }, [workouts, plan, todayDate, days])

  const historyDays = view?.loads.firstDay
    ? Math.round((Date.parse(todayDate) - Date.parse(view.loads.firstDay)) / 86_400_000)
    : 0
  useEffect(() => {
    if (!workouts) return
    analytics.trackEvent(
      AnalyticsEvents.diaryFormOpened(historyDays < FORM_SETTLING_DAYS ? '<42' : historyDays <= 180 ? '42-180' : '>180'),
    )
  }, [workouts != null]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!isLoggedIn) return <AuthFlow onLoginSuccess={() => {}} />
  if (isLoading) return <Loading />
  if (isError) return <ErrorMessage message={(error as Error).message} />
  if (!view) return null

  const all: FormDay[] = [...view.series, ...view.ahead]
  const raceDays = new Set((plan ?? []).filter((p) => p.workoutType === 'RACE').map((p) => p.plannedDate))
  const labels = all.map((d) => d.date)
  const fitnessColor = color('var(--les-chart-form-fitness)')
  const fatigueColor = color('var(--les-chart-form-fatigue)')
  const freshColor = color('var(--les-chart-form-freshness-positive)')
  const tiredColor = color('var(--les-chart-form-freshness-negative)')
  const data = {
    labels,
    datasets: [
      {
        type: 'line' as const,
        label: 'Фитнес (CTL)',
        data: all.map((d) => d.ctl),
        borderColor: fitnessColor,
        backgroundColor: fitnessColor,
        borderWidth: 3,
        pointRadius: 0,
        segment: { borderDash: (ctx: { p1DataIndex: number }) => (all[ctx.p1DataIndex]?.isForecast ? [6, 4] : undefined) },
        yAxisID: 'y',
      },
      {
        type: 'line' as const,
        label: 'Усталость (ATL)',
        data: all.map((d) => d.atl),
        borderColor: fatigueColor,
        backgroundColor: fatigueColor,
        borderWidth: 1.5,
        pointRadius: 0,
        segment: { borderDash: (ctx: { p1DataIndex: number }) => (all[ctx.p1DataIndex]?.isForecast ? [6, 4] : undefined) },
        yAxisID: 'y',
      },
      {
        type: 'bar' as const,
        label: 'Свежесть (TSB)',
        data: all.map((d) => d.tsb),
        backgroundColor: all.map((d) =>
          withAlpha(d.tsb >= 0 ? freshColor : tiredColor, d.isForecast ? 0.33 : 0.8),
        ),
        yAxisID: 'y1',
      },
    ] as ChartDataset<'bar', number[]>[],
  }
  const options: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      tooltip: {
        callbacks: {
          title: (items) => {
            const d = all[items[0].dataIndex]
            return `${dayTitle(d.date)}${d.isForecast ? ' (прогноз)' : ''}${raceDays.has(d.date) ? ' · старт' : ''}`
          },
          label: (item) => `${item.dataset.label}: ${roundHalfUp(item.parsed.y as number)}`,
          afterBody: (items) => {
            const d = all[items[0].dataIndex]
            const f = freshnessText(d)
            return [`Нагрузка дня: ${roundHalfUp(d.load)}`, ...(f ? [`Свежесть: ${f}`] : [])]
          },
        },
      },
      annotation: {
        annotations: Object.fromEntries(
          labels
            .map((date, i) => [date, i] as const)
            .filter(([date]) => raceDays.has(date))
            .map(([date, i]) => [
              `race-${date}`,
              { type: 'line', xMin: i, xMax: i, borderColor: color('var(--les-chart-main-race)'), borderWidth: 2, label: { display: true, content: '⚑', position: 'start' } },
            ]),
        ),
      },
    },
    scales: {
      x: { ticks: { maxTicksLimit: 8, callback: (_v, i) => dayTitle(labels[i]) } },
      y: { position: 'left', title: { display: true, text: 'CTL / ATL' } },
      y1: { position: 'right', grid: { drawOnChartArea: false }, title: { display: true, text: 'TSB' } },
    },
  }

  const todayForm = view.today
  const zone = todayForm ? freshnessZone(todayForm) : null
  const raceDay = view.ahead[view.ahead.length - 1]
  const raceZone = raceDay ? freshnessZone(raceDay) : null
  const needsTaper = raceZone != null && (raceZone === 'HIGH_FATIGUE' || raceZone === 'BUILDING' || raceZone === 'MAINTAINING')

  return (
    <div className="mx-auto flex min-h-screen max-w-4xl flex-col gap-4 bg-bg p-4 text-fg">
      <header className="flex items-center gap-2">
        <button type="button" onClick={() => navigate(-1)} aria-label="Назад" className="px-2 text-xl">
          ←
        </button>
        <h1 className="text-lg font-medium">Форма</h1>
      </header>

      {view.series.length === 0 ? (
        <p className="text-sm">Форма появится после первых тренировок. Ставьте RPE после тренировки — так она точнее.</p>
      ) : (
        <>
          {todayForm && (
            <div className="flex items-center gap-3 rounded-lg border border-outline-variant bg-surface p-4">
              {zone && <span className="inline-block h-3 w-3 rounded-full" style={{ background: FRESHNESS_COLORS[zone] }} />}
              <div>
                <div className="text-base font-medium">Форма {roundHalfUp(todayForm.ctl)}</div>
                <div className="text-sm text-on-surface-variant">
                  {[
                    `усталость ${roundHalfUp(todayForm.atl)}`,
                    freshnessText(todayForm) && `свежесть ${freshnessText(todayForm)}`,
                    zone && FRESHNESS_LABELS[zone],
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            </div>
          )}
          {isSettling(view.loads, todayDate) && (
            <p className="text-sm text-on-surface-variant">Форма уточняется: мало истории (меньше 42 дней) — фитнес пока занижен.</p>
          )}

          <div className="inline-flex self-start overflow-hidden rounded-full border border-outline">
            {(
              [
                ['days90', '90 дней'],
                ['season', 'Сезон'],
              ] as [Range, string][]
            ).map(([r, label]) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-4 py-1.5 text-sm ${range === r ? 'bg-secondary-container text-on-secondary-container' : 'text-fg'}`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="h-80 rounded-lg border border-outline-variant bg-surface p-2">
            <Bar data={data} options={options} />
          </div>
          <p className="text-xs text-on-surface-variant">Пунктир и бледные столбики — прогноз по плану, ⚑ — старты.</p>

          {view.race && raceDay && (
            <div className="rounded-lg border border-outline-variant bg-surface p-4">
              <div className="text-base font-medium">{view.race.title ?? 'Ближайший старт'}</div>
              <div className="text-sm text-on-surface-variant">
                К старту {dayTitle(view.race.plannedDate)}
                {view.race.racePriority ? ` (${view.race.racePriority})` : ''}: свежесть {freshnessText(raceDay) ?? '—'}
                {raceZone ? ` — в зоне «${FRESHNESS_LABELS[raceZone]}»` : ''}
              </div>
              {needsTaper && (
                <div className="mt-1 text-sm text-primary">
                  Снизьте объём последних 10 дней примерно на 30 %, чтобы прийти на старт свежим.
                </div>
              )}
            </div>
          )}

          <p className="text-sm text-on-surface-variant">
            По {view.loads.workoutsWithRpe} из {view.loads.workoutsCount} тренировок — оценка спортсмена, остальные — по
            типу тренировки.
          </p>
          <p className="text-xs text-on-surface-variant">
            Фитнес (CTL) — нагрузка sRPE (RPE × минуты), усреднённая за ~6 недель; усталость (ATL) — за неделю; свежесть
            (TSB) — разница утром дня, долей от фитнеса. Начало ряда — {addDays(todayDate, -(days - 1))}.
          </p>
        </>
      )}
    </div>
  )
}
