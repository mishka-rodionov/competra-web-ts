import { BarElement, Chart } from 'chart.js'
import type { ChartDataset } from 'chart.js'
import { useMemo, useState, type ReactNode } from 'react'
import { Bar, Line } from 'react-chartjs-2'
import { Link, useNavigate } from 'react-router-dom'
import { useIsLoggedIn } from '../auth/useIsLoggedIn'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import { AuthFlow } from '../features/auth/AuthFlow'
import { formatKm, formatTotalDuration, monthTitle, shortRangeTitle } from '../features/diary/diaryFormat'
import { TimeInZones } from '../features/diary/HeartRateViews'
import { usePlannedSessions, useWorkouts } from '../features/diary/hooks'
import { SKIP_REASON_LABELS, loadCoverageText, planProgressText, workoutsCountText } from '../features/diary/diaryFormat'
import { planProgress } from '../lib/diaryPlan'
import { loadBuckets, loadOf, type LoadBucket } from '../lib/trainingLoad'
import { sportColor, sportTypeShortLabel } from '../features/diary/labels'
import { useUserProfile } from '../features/profile/hooks'
import { analytics } from '../lib/analytics/analytics'
import { AnalyticsEvents } from '../lib/analytics/events'
import { useChartColors } from '../lib/chartColors'
import '../lib/chartSetup'
import {
  SPORT_ORDER,
  bucketTotal,
  cumulativeVolume,
  isCountedInStats,
  percentChange,
  periodOf,
  previousPeriod,
  rangeDays,
  shiftPeriod,
  summarize,
  today,
  totalsOf,
  volumeBuckets,
  workoutsIn,
  type DiaryPeriod,
  type DiaryPeriodType,
  type SportTotals,
} from '../lib/diaryStats'
import { zoneCoverageText } from '../lib/diaryZones'
import { heartRateZones } from '../lib/heartRate'

Chart.register(BarElement)

type Metric = 'time' | 'distance'

const PERIOD_OPTIONS: [DiaryPeriodType, string][] = [
  ['WEEK', 'Неделя'],
  ['MONTH', 'Месяц'],
  ['YEAR', 'Год'],
]
const WEEKDAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const MONTH_LETTERS = ['Я', 'Ф', 'М', 'А', 'М', 'И', 'И', 'А', 'С', 'О', 'Н', 'Д']

function periodTitle(period: DiaryPeriod, currentYear: number): string {
  if (period.type === 'WEEK') return shortRangeTitle(period.range, currentYear)
  if (period.type === 'MONTH') return monthTitle(period.range.start.slice(0, 7))
  return period.range.start.slice(0, 4)
}

function metricValue(t: SportTotals, metric: Metric): number {
  return metric === 'time' ? t.durationSeconds : t.distanceMeters
}

/** Значение для оси графика: часы или километры. */
function axisValue(v: number, metric: Metric): number {
  return metric === 'time' ? v / 3600 : v / 1000
}

function formatMetric(v: number, metric: Metric): string {
  return metric === 'time' ? formatTotalDuration(v) : formatKm(v)
}

/** «Статистика» дневника (`/diary/stats`): итоги, объём, виды спорта, время в зонах, накопительный объём за год. */
export function DiaryStatsPage() {
  const navigate = useNavigate()
  const isLoggedIn = useIsLoggedIn()
  const { data: allWorkouts, isLoading, isError, error } = useWorkouts()
  const { data: profile } = useUserProfile()
  const { data: plannedSessions } = usePlannedSessions()
  const todayDate = today()
  const currentYear = Number(todayDate.slice(0, 4))
  const [period, setPeriod] = useState<DiaryPeriod>(() => periodOf('MONTH', todayDate))
  const [sport, setSport] = useState<string | null>(null)
  const [metric, setMetric] = useState<Metric>('time')

  const zones = useMemo(
    () => heartRateZones(profile?.maxHeartRate, profile?.restingHeartRate, profile?.birthDate),
    [profile?.maxHeartRate, profile?.restingHeartRate, profile?.birthDate],
  )

  const computed = useMemo(() => {
    const workouts = (allWorkouts ?? []).filter(isCountedInStats)
    const inPeriod = workoutsIn(workouts, period.range)
    const available = [...new Set([...inPeriod.map((w) => w.sportType), ...(sport ? [sport] : [])])].sort(
      (a, b) => (SPORT_ORDER.indexOf(a) + 1 || 99) - (SPORT_ORDER.indexOf(b) + 1 || 99),
    )
    const bySport = sport ? workouts.filter((w) => w.sportType === sport) : workouts
    const sessions = (plannedSessions ?? []).filter((s) => !sport || s.sportType === sport)
    const isYear = period.type === 'YEAR'
    const year = Number(period.range.start.slice(0, 4))
    return {
      available,
      summary: summarize(workoutsIn(bySport, period.range), zones),
      previous: totalsOf(workoutsIn(bySport, previousPeriod(period).range)),
      buckets: volumeBuckets(bySport, period),
      cumulative: isYear ? cumulativeVolume(bySport, year) : null,
      previousCumulative: isYear ? cumulativeVolume(bySport, year - 1) : null,
      loadBuckets: loadBuckets(bySport, sessions, period),
      load: loadOf(workoutsIn(bySport, period.range), zones),
      plan: planProgress(sessions, bySport, period.range),
    }
  }, [allWorkouts, plannedSessions, period, sport, zones])

  if (!isLoggedIn) return <AuthFlow onLoginSuccess={() => {}} />

  const isCurrentPeriod = todayDate <= period.range.end

  function selectPeriodType(type: DiaryPeriodType) {
    if (type === period.type) return
    analytics.trackEvent(
      AnalyticsEvents.diaryStatsPeriodChanged(type.toLowerCase() as 'week' | 'month' | 'year'),
    )
    setPeriod(periodOf(type, todayDate))
  }

  const { summary, previous, buckets } = computed
  const previousLabel =
    period.type === 'WEEK'
      ? 'к прошлой неделе'
      : period.type === 'MONTH'
        ? 'к прошлому месяцу'
        : 'к прошлому году'

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <header className="flex items-center gap-2 border-b border-outline-variant px-2 py-3">
        <button type="button" onClick={() => navigate('/diary')} aria-label="Назад" className="px-2 text-xl">
          ←
        </button>
        <h1 className="flex-1 text-lg font-medium">Статистика</h1>
        <Link to="/diary/form" className="px-2 text-sm text-primary">
          Форма
        </Link>
      </header>

      <div className="flex flex-col gap-4 p-4">
        <div className="flex overflow-hidden rounded-full border border-outline">
          {PERIOD_OPTIONS.map(([type, label]) => (
            <button
              key={type}
              type="button"
              onClick={() => selectPeriodType(type)}
              className={`flex-1 py-1.5 text-sm ${period.type === type ? 'bg-secondary-container text-on-secondary-container' : 'text-fg'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Прошлый период"
            onClick={() => setPeriod(shiftPeriod(period, -1))}
            className="rounded-md px-3 py-1 text-lg hover:bg-surface-variant"
          >
            ‹
          </button>
          <span className="flex-1 text-center text-base font-medium">{periodTitle(period, currentYear)}</span>
          <button
            type="button"
            aria-label="Следующий период"
            disabled={isCurrentPeriod}
            onClick={() => setPeriod(shiftPeriod(period, 1))}
            className="rounded-md px-3 py-1 text-lg hover:bg-surface-variant disabled:opacity-30"
          >
            ›
          </button>
        </div>

        {isLoading ? (
          <Loading />
        ) : isError ? (
          <ErrorMessage message={(error as Error).message} />
        ) : (
          <>
            {computed.available.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <Chip selected={sport == null} onClick={() => setSport(null)}>
                  Все
                </Chip>
                {computed.available.map((s) => (
                  <Chip key={s} selected={sport === s} onClick={() => setSport(s)}>
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: sportColor(s) }}
                    />
                    {sportTypeShortLabel(s)}
                  </Chip>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <Tile
                label="Тренировок"
                value={`${summary.workoutsCount}`}
                change={percentChange(summary.workoutsCount, previous.workoutsCount)}
                previousLabel={previousLabel}
              />
              <Tile
                label="Время"
                value={formatTotalDuration(summary.durationSeconds)}
                change={percentChange(summary.durationSeconds, previous.durationSeconds)}
                previousLabel={previousLabel}
              />
              <Tile
                label="Дистанция"
                value={formatKm(summary.distanceMeters)}
                change={percentChange(summary.distanceMeters, previous.distanceMeters)}
                previousLabel={previousLabel}
              />
              <Tile
                label="Набор высоты"
                value={`${summary.elevationGainMeters} м`}
                change={percentChange(summary.elevationGainMeters, previous.elevationGainMeters)}
                previousLabel={previousLabel}
              />
            </div>

            {summary.workoutsCount === 0 && (
              <p className="text-sm text-on-surface-variant">В этом периоде нет выполненных тренировок</p>
            )}

            <Section title="Объём">
              <div className="mb-2 inline-flex overflow-hidden rounded-full border border-outline">
                {(
                  [
                    ['time', 'Время'],
                    ['distance', 'Км'],
                  ] as [Metric, string][]
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMetric(m)}
                    className={`px-4 py-1 text-sm ${metric === m ? 'bg-secondary-container text-on-secondary-container' : 'text-fg'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <VolumeChart
                buckets={buckets}
                periodType={period.type}
                metric={metric}
                planned={computed.loadBuckets}
              />
              {planProgressText(computed.plan) && (
                <p className="mt-2 text-sm text-on-surface-variant">
                  {planProgressText(computed.plan)}
                  <br />
                  План — контур, факт — заливка
                </p>
              )}
            </Section>

            {Object.keys(computed.plan.skippedByReason).length > 0 && (
              <Section title="Пропуски">
                {Object.entries(SKIP_REASON_LABELS)
                  .filter(([r]) => computed.plan.skippedByReason[r])
                  .map(([r, label]) => (
                    <p key={r} className="text-sm text-fg">
                      {label[0].toUpperCase() + label.slice(1)} — {computed.plan.skippedByReason[r]}
                    </p>
                  ))}
                <p className="text-xs text-on-surface-variant">Пропущенные с причиной не считаются невыполненными.</p>
              </Section>
            )}

            {computed.load.workoutsCount > 0 && (
              <Section title={period.type === 'WEEK' ? 'Нагрузка по дням' : 'Нагрузка по неделям'}>
                <LoadChart buckets={computed.loadBuckets} periodType={period.type} />
                <p className="mt-2 text-sm text-on-surface-variant">
                  {computed.load.workoutsWithRpe > 0
                    ? `sRPE (RPE × минуты): ${computed.load.sessionRpe} · ${loadCoverageText(computed.load)}`
                    : 'Поставьте RPE после тренировок — нагрузка считается по оценке «Как тяжело было?»'}
                </p>
                {computed.load.trimp != null && computed.load.workoutsWithHeartRate > 0 && (
                  <p className="text-sm text-on-surface-variant">
                    TRIMP по пульсу: {computed.load.trimp} · по {computed.load.workoutsWithHeartRate} из{' '}
                    {workoutsCountText(computed.load.workoutsCount)} с пульсом
                  </p>
                )}
              </Section>
            )}

            {Object.keys(summary.bySport).length > 0 && (
              <Section title="По видам спорта">
                <ul className="flex flex-col gap-1">
                  {Object.entries(summary.bySport)
                    .sort(([, a], [, b]) => b.durationSeconds - a.durationSeconds)
                    .map(([s, t]) => (
                      <li key={s} className="flex items-center gap-2 text-sm">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: sportColor(s) }}
                        />
                        <span className="flex-1">{sportTypeShortLabel(s)}</span>
                        <span>
                          {formatTotalDuration(t.durationSeconds)}
                          {summary.durationSeconds > 0 &&
                            ` · ${Math.round((t.durationSeconds * 100) / summary.durationSeconds)} %`}
                        </span>
                      </li>
                    ))}
                </ul>
              </Section>
            )}

            <Section title="Время в зонах">
              {(() => {
                // Покрытие с ручными зонами (этап 4е): «по 7 из 9 тренировок: 5 по пульсу, 2 вручную».
                const manualCount = summary.workoutsWithManualZones
                const heartRateCount = zones ? summary.workoutsWithHeartRate : 0
                if (!summary.timeInZonesSec) {
                  return (
                    <p className="text-sm text-on-surface-variant">
                      Задайте ЧСС макс в профиле, чтобы видеть время в пульсовых зонах.{' '}
                      <Link to="/profile/edit" className="text-primary">
                        Настроить зоны
                      </Link>
                    </p>
                  )
                }
                if (heartRateCount + manualCount === 0) {
                  return (
                    <p className="text-sm text-on-surface-variant">
                      В этом периоде нет тренировок с пульсом или временем по зонам
                    </p>
                  )
                }
                return (
                  <>
                    <TimeInZones secondsByZone={summary.timeInZonesSec} zones={zones} />
                    <p className="mt-2 text-sm text-on-surface-variant">
                      {zoneCoverageText(summary.workoutsCount, heartRateCount, manualCount)}
                    </p>
                    {!zones && (
                      <Link to="/profile/edit" className="text-sm text-primary">
                        Настроить зоны пульса
                      </Link>
                    )}
                  </>
                )
              })()}
            </Section>

            {computed.cumulative && computed.previousCumulative && (
              <Section title="С начала года">
                <CumulativeChart
                  current={
                    metric === 'time'
                      ? computed.cumulative.durationSeconds
                      : computed.cumulative.distanceMeters
                  }
                  previous={
                    metric === 'time'
                      ? computed.previousCumulative.durationSeconds
                      : computed.previousCumulative.distanceMeters
                  }
                  shownDays={
                    period.range.start.slice(0, 4) === todayDate.slice(0, 4)
                      ? rangeDays({ start: period.range.start, end: todayDate }).length
                      : computed.cumulative.durationSeconds.length
                  }
                  year={Number(period.range.start.slice(0, 4))}
                  metric={metric}
                />
              </Section>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-lg border px-3 py-1 text-sm ${selected ? 'border-secondary-container bg-secondary-container text-on-secondary-container' : 'border-outline text-fg'}`}
    >
      {children}
    </button>
  )
}

function Tile({
  label,
  value,
  change,
  previousLabel,
}: {
  label: string
  value: string
  change: number | null
  previousLabel: string
}) {
  return (
    <div className="flex flex-col rounded-lg bg-surface-variant p-3">
      <span className="text-xs text-on-surface-variant">{label}</span>
      <span className="text-xl font-medium">{value}</span>
      {/* У прошлого периода нет данных — разницу не показываем. */}
      {change != null && (
        <span className="text-xs text-on-surface-variant">
          {change > 0 ? '+' : ''}
          {change} % {previousLabel}
        </span>
      )}
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-base font-medium">{title}</h2>
      {children}
    </section>
  )
}

/** Подписи корзин: дни недели, числа понедельников месяца или буквы месяцев года. */
function bucketLabels(ranges: { start: string }[], periodType: DiaryPeriodType): string[] {
  return ranges.map((r, i) => {
    if (periodType === 'WEEK') return WEEKDAY_SHORT[i]
    if (periodType === 'MONTH') return String(Number(r.start.slice(8)))
    // Год: буква месяца у первой недели месяца (по понедельнику) — неделя 1 января может относиться к прошлому году.
    const month = r.start.slice(5, 7)
    return i === 0 || ranges[i - 1].start.slice(5, 7) !== month ? MONTH_LETTERS[Number(month) - 1] : ''
  })
}

/** Столбики объёма, разбитые по цветам видов спорта; план (сумма целей плановых) — контуром поверх. */
function VolumeChart({
  buckets,
  periodType,
  metric,
  planned,
}: {
  buckets: ReturnType<typeof volumeBuckets>
  periodType: DiaryPeriodType
  metric: Metric
  planned: LoadBucket[]
}) {
  const color = useChartColors()
  const { data, options } = useMemo(() => {
    const labels = bucketLabels(
      buckets.map((b) => b.range),
      periodType,
    )
    const planValues = planned.map((p) =>
      metric === 'time' ? p.plannedDurationSeconds : p.plannedDistanceMeters,
    )
    const hasPlan = planValues.some((v) => v > 0)
    const sports = [...new Set(buckets.flatMap((b) => Object.keys(b.bySport)))].sort(
      (a, b) => (SPORT_ORDER.indexOf(a) + 1 || 99) - (SPORT_ORDER.indexOf(b) + 1 || 99),
    )
    return {
      data: {
        labels,
        datasets: [
          ...sports.map((s): ChartDataset<'bar', number[]> => ({
            label: sportTypeShortLabel(s),
            data: buckets.map((b) => axisValue(b.bySport[s] ? metricValue(b.bySport[s], metric) : 0, metric)),
            backgroundColor: color(sportColor(s)),
            borderRadius: 3,
            stack: 'volume',
            // Факт и план — в одном месте категории: контур плана накрывает столбик факта.
            grouped: false,
          })),
          ...(hasPlan
            ? [
                {
                  label: 'План',
                  data: planValues.map((v) => axisValue(v, metric)),
                  backgroundColor: 'transparent',
                  borderColor: color('var(--les-on-surface-variant)'),
                  borderWidth: 1.5,
                  borderRadius: 3,
                  // Своя стопка: контур плана начинается с нуля и рисуется поверх факта.
                  stack: 'plan',
                  grouped: false,
                  order: -1,
                } satisfies ChartDataset<'bar', number[]>,
              ]
            : []),
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false as const,
        plugins: {
          legend: { display: sports.length > 1 || hasPlan, position: 'bottom' as const },
          tooltip: {
            callbacks: {
              title: (items: { dataIndex: number }[]) => {
                const b = buckets[items[0]?.dataIndex ?? 0]
                return b
                  ? `${shortRangeTitle(b.range, Number(b.range.start.slice(0, 4)))} · ${formatMetric(metricValue(bucketTotal(b), metric), metric)}`
                  : ''
              },
              label: (item: { dataset: { label?: string }; raw: unknown }) =>
                `${item.dataset.label}: ${formatMetric(Math.round(Number(item.raw) * (metric === 'time' ? 3600 : 1000)), metric)}`,
            },
          },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { autoSkip: false, maxRotation: 0 } },
          y: {
            stacked: true,
            beginAtZero: true,
            title: { display: true, text: metric === 'time' ? 'ч' : 'км' },
          },
        },
      },
    }
  }, [buckets, periodType, metric, planned, color])
  return (
    <div className="h-56">
      <Bar data={data} options={options} />
    </div>
  )
}

/** Столбики нагрузки sRPE по тем же корзинам, что и объём. */
function LoadChart({ buckets, periodType }: { buckets: LoadBucket[]; periodType: DiaryPeriodType }) {
  const color = useChartColors()
  const { data, options } = useMemo(
    () => ({
      data: {
        labels: bucketLabels(
          buckets.map((b) => b.range),
          periodType,
        ),
        datasets: [
          {
            label: 'sRPE',
            data: buckets.map((b) => b.load.sessionRpe),
            backgroundColor: color('var(--les-chart-load)'),
            borderRadius: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false as const,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items: { dataIndex: number }[]) => {
                const b = buckets[items[0]?.dataIndex ?? 0]
                return b ? shortRangeTitle(b.range, Number(b.range.start.slice(0, 4))) : ''
              },
              label: (item: { dataIndex: number }) => {
                const b = buckets[item.dataIndex]
                return b
                  ? `sRPE ${b.load.sessionRpe} · по ${b.load.workoutsWithRpe} из ${b.load.workoutsCount}`
                  : ''
              },
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { autoSkip: false, maxRotation: 0 } },
          y: { beginAtZero: true },
        },
      },
    }),
    [buckets, periodType, color],
  )
  return (
    <div className="h-44">
      <Bar data={data} options={options} />
    </div>
  )
}

/** Накопительный объём с начала года: этот год (до сегодня) и прошлый. */
function CumulativeChart({
  current,
  previous,
  shownDays,
  year,
  metric,
}: {
  current: number[]
  previous: number[]
  shownDays: number
  year: number
  metric: Metric
}) {
  const color = useChartColors()
  const { data, options } = useMemo(() => {
    const toPoints = (values: number[]) => values.map((v, i) => ({ x: i + 1, y: axisValue(v, metric) }))
    const shown = current.slice(0, shownDays)
    return {
      data: {
        datasets: [
          {
            label: `${year} · ${formatMetric(shown[shown.length - 1] ?? 0, metric)}`,
            data: toPoints(shown),
            borderColor: color('var(--les-chart-year)'),
            borderWidth: 2.5,
            pointRadius: 0,
          },
          {
            label: `${year - 1} · ${formatMetric(previous[previous.length - 1] ?? 0, metric)}`,
            data: toPoints(previous),
            borderColor: color('var(--les-chart-previous-year)'),
            borderWidth: 1.5,
            borderDash: [6, 6],
            pointRadius: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false as const,
        parsing: false as const,
        plugins: { legend: { position: 'bottom' as const }, tooltip: { enabled: false } },
        scales: {
          x: { type: 'linear' as const, min: 1, max: 366, title: { display: true, text: 'день года' } },
          y: { beginAtZero: true, title: { display: true, text: metric === 'time' ? 'ч' : 'км' } },
        },
      },
    }
  }, [current, previous, shownDays, year, metric, color])
  return (
    <div className="h-56">
      <Line data={data} options={options} />
    </div>
  )
}
