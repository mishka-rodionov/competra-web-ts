import type { Chart as ChartJS } from 'chart.js'
import { useMemo, useRef, useState } from 'react'
import { Line } from 'react-chartjs-2'
import { useNavigate, useParams } from 'react-router-dom'
import { CompetitionPageHeader } from '../components/CompetitionPageHeader'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import { useCompetitionDetail, useDistances, useParticipants, useResults, useSelectedRun } from '../features/competition-detail/hooks'
import { useChartColors, withAlpha } from '../lib/chartColors'
import '../lib/chartSetup'
import { raceGraphColor } from '../lib/chartSetup'
import { formatTime } from '../lib/dateUtils'
import { courseIdOf, resultsOfRun } from '../lib/runTotals'
import { buildRaceGraphData, buildSplitsTable, sortedForResults } from '../lib/splitsTable'

const DEFAULT_VISIBLE_COUNT = 10
/** Шкала отставания не короче этого, даже если отставать некому. */
const MIN_AXIS_SECONDS = 10

export function RaceGraphPage() {
  const { id, groupId } = useParams<{ id: string; groupId: string }>()
  const competitionId = id!
  const numericGroupId = Number(groupId)
  const navigate = useNavigate()
  const themeColor = useChartColors()
  const chartRef = useRef<ChartJS<'line'>>(null)

  const { data: detail, isLoading: detailLoading, isError, error } = useCompetitionDetail(competitionId)
  const { data: participants, isLoading: participantsLoading } = useParticipants(competitionId)
  const { data: results, isLoading: resultsLoading } = useResults(competitionId, detail?.status ?? '')
  const { data: distances } = useDistances(competitionId)
  const { runId, runs, run, isLoading: runsLoading } = useSelectedRun(competitionId)

  const group = detail?.participantGroups.find((g) => g.groupId === numericGroupId)
  // Лабиринт: результаты и дистанция — открытого захода.
  const distanceId = courseIdOf(runs, runId, numericGroupId, group?.distanceId)
  const title = `График: ${group?.title ?? ''}${run ? ` · ${run.title}` : ''}`
  const isLoading = detailLoading || participantsLoading || resultsLoading || runsLoading

  const data = useMemo(() => {
    if (!participants || !results || !detail) return null
    const groupParticipants = participants.filter((p) => p.groupId === numericGroupId)
    const distance = distances?.find((d) => d.id === distanceId)
    const runResults = resultsOfRun(results, runId)
    const sorted = sortedForResults(groupParticipants, runResults)
    const table = buildSplitsTable(sorted, runResults, distance)
    return buildRaceGraphData(table)
  }, [participants, results, detail, distances, distanceId, runId, numericGroupId])

  const [visibleIds, setVisibleIds] = useState<Set<string> | null>(null)
  const [highlightedId, setHighlightedId] = useState<string | null>(null)

  const effectiveVisibleIds =
    visibleIds ??
    new Set(
      (data?.series ?? [])
        .slice()
        .sort((a, b) => (a.result?.rank ?? Infinity) - (b.result?.rank ?? Infinity))
        .slice(0, DEFAULT_VISIBLE_COUNT)
        .map((s) => s.participant.id),
    )

  if (isLoading) return <Loading />
  if (isError) return <ErrorMessage message={(error as Error).message} />
  if (!data || data.series.length === 0) {
    return (
      <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
        <CompetitionPageHeader title={title} competitionTitle={detail?.title} onBack={() => navigate(-1)} />
        <p className="p-4 text-on-surface-variant">Нет финишировавших участников для графика</p>
      </div>
    )
  }

  const columnLabels = new Map<number, string>([[0, 'Старт'], ...data.columns.map((c) => [c.positionIndex, `КП${c.controlPoint}`] as const)])

  // Датасеты для ВСЕХ участников всегда присутствуют в массиве — видимость управляется через
  // нативный флаг Chart.js `hidden`, а не фильтрацией массива. react-chartjs-2 сопоставляет старые
  // и новые датасеты между рендерами по label; если участника убирать из массива при снятии
  // чекбокса, а потом добавлять обратно, это сопоставление сбивается и линия перестаёт
  // отрисовываться, хотя данные в chartData уже снова её содержат.
  const chartData = {
    datasets: data.series.map((series) => {
      const originalIndex = data.series.indexOf(series)
      const color = themeColor(raceGraphColor(originalIndex))
      const isDimmed = highlightedId != null && highlightedId !== series.participant.id
      return {
        label: `${series.participant.lastName} ${series.participant.firstName}`.trim(),
        data: series.points.filter((p) => p.deltaSeconds != null).map((p) => ({ x: p.positionIndex, y: p.deltaSeconds! })),
        borderColor: isDimmed ? withAlpha(color, 0.25) : color,
        backgroundColor: color,
        pointRadius: 2,
        borderWidth: isDimmed ? 2 : 3,
        hidden: !effectiveVisibleIds.has(series.participant.id),
      }
    }),
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <CompetitionPageHeader title={title} competitionTitle={detail?.title} onBack={() => navigate(-1)} />
      <div className="flex flex-col gap-2 p-4">
        <div className="flex justify-end">
          <button type="button" onClick={() => chartRef.current?.resetZoom()} className="rounded-md border border-outline px-3 py-1 text-xs text-fg">
            Сбросить масштаб
          </button>
        </div>
        <div style={{ height: 320 }}>
          <Line
            ref={chartRef}
            data={chartData}
            options={{
              animation: false,
              maintainAspectRatio: false,
              scales: {
                x: { type: 'linear', ticks: { callback: (v) => columnLabels.get(Math.round(Number(v))) ?? '', stepSize: 1 } },
                // Шаг — целые секунды и запас по шкале: когда все точки на нуле (один финишировавший), Chart.js
                // делит отрезок −1…1 на доли секунды, и подписи повторяют «0:00» и «-0:00».
                y: {
                  reverse: true,
                  suggestedMin: 0,
                  suggestedMax: MIN_AXIS_SECONDS,
                  title: { display: true, text: 'Отставание от лидера' },
                  ticks: { precision: 0, callback: (v) => formatTime(Number(v)) },
                },
              },
              plugins: {
                legend: { display: false },
                tooltip: {
                  callbacks: {
                    title: (items) => (items[0] ? (chartData.datasets[items[0].datasetIndex].label ?? '') : ''),
                    label: (item) => {
                      const x = item.parsed.x ?? 0
                      const delta = item.parsed.y ?? 0
                      const label = columnLabels.get(x) ?? `#${x}`
                      return `${label} · ${delta === 0 ? 'Лидер' : formatTime(delta)}`
                    },
                  },
                },
                zoom: {
                  limits: { x: { min: 'original', max: 'original' } },
                  pan: { enabled: true, mode: 'x' },
                  zoom: { wheel: { enabled: true, speed: 0.02 }, pinch: { enabled: true }, mode: 'x' },
                },
              },
            }}
          />
        </div>

        <h2 className="mt-2 text-base font-medium text-fg">Участники</h2>
        {data.series.map((series) => {
          const originalIndex = data.series.indexOf(series)
          const isVisible = effectiveVisibleIds.has(series.participant.id)
          const isHighlighted = highlightedId === series.participant.id
          return (
            // Не <button disabled> с вложенным чекбоксом: в Chromium disabled-предок останавливает
            // всплытие click/change от ЛЮБЫХ потомков, включая вложенный <input> — чекбокс нативно
            // переключается визуально, но React-обработчик не срабатывает и участника было не
            // включить обратно после скрытия. Обычный <div> + проверка isVisible внутри обработчика.
            <div
              key={series.participant.id}
              onClick={() => isVisible && setHighlightedId(isHighlighted ? null : series.participant.id)}
              className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left ${isHighlighted ? 'bg-primary-container' : ''}`}
            >
              <input
                type="checkbox"
                checked={isVisible}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const next = new Set(effectiveVisibleIds)
                  if (e.target.checked) next.add(series.participant.id)
                  else {
                    next.delete(series.participant.id)
                    if (isHighlighted) setHighlightedId(null)
                  }
                  setVisibleIds(next)
                }}
              />
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: raceGraphColor(originalIndex) }} />
              <span className={`text-sm text-fg ${isHighlighted ? 'font-bold' : ''}`}>
                {`${series.participant.lastName} ${series.participant.firstName}`.trim()}
                {series.participant.isOutOfCompetition
                  ? ' · Вне конкурса'
                  : series.result?.rank != null
                    ? ` · Место ${series.result.rank}`
                    : ''}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
