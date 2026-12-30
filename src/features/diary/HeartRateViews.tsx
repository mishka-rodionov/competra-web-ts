import { useMemo } from 'react'
import { Line } from 'react-chartjs-2'
import { useChartColors, withAlpha } from '../../lib/chartColors'
import '../../lib/chartSetup'
import { formatTime } from '../../lib/dateUtils'
import {
  HEART_RATE_ZONE_CHART_COLORS,
  HEART_RATE_ZONE_LABELS,
  MAX_SAMPLE_GAP_SEC,
  ZONE_COUNT,
  type HeartRateSample,
  type HeartRateZones,
} from '../../lib/heartRate'

function zoneRange(zones: HeartRateZones, zone: number): string {
  if (zone === 0) return `< ${zones.bounds[0]}`
  if (zone === ZONE_COUNT) return `${zones.bounds[zone - 1]}+`
  return `${zones.bounds[zone - 1]}–${zones.bounds[zone] - 1}`
}

/** Границы пяти зон списком — предпросмотр в редакторе профиля. */
export function HeartRateZonesList({ zones }: { zones: HeartRateZones }) {
  return (
    <ul className="flex flex-col gap-1">
      {[1, 2, 3, 4, 5].map((zone) => (
        <li key={zone} className="flex items-center gap-2 text-sm text-fg">
          <span className="inline-block h-3 w-3 rounded-sm" style={{ backgroundColor: HEART_RATE_ZONE_CHART_COLORS[zone] }} />
          <span className="flex-1">{HEART_RATE_ZONE_LABELS[zone]}</span>
          <span className="tabular-nums">{zoneRange(zones, zone)} уд/мин</span>
        </li>
      ))}
    </ul>
  )
}

/** График пульса по времени (минуты от начала); при зонах — цветные полосы зон. Разрывы дольше 5 с не соединяются. */
export function HeartRateChart({ samples, zones }: { samples: HeartRateSample[]; zones: HeartRateZones | null }) {
  const color = useChartColors()
  const { data, options } = useMemo(() => {
    const t0 = samples[0]?.timestampMs ?? 0
    const points: { x: number; y: number }[] = []
    samples.forEach((s, i) => {
      if (i > 0 && s.timestampMs - samples[i - 1].timestampMs > MAX_SAMPLE_GAP_SEC * 1000) {
        points.push({ x: (s.timestampMs - t0) / 60000, y: NaN })
      }
      points.push({ x: (s.timestampMs - t0) / 60000, y: s.bpm })
    })
    const bpms = samples.map((s) => s.bpm)
    const yMin = Math.min(...bpms, zones?.bounds[0] ?? Infinity) - 5
    const yMax = Math.max(...bpms, zones?.maxHeartRate ?? 0) + 5
    const annotations: Record<string, object> = {}
    if (zones) {
      for (let zone = 1; zone <= ZONE_COUNT; zone++) {
        annotations[`z${zone}`] = {
          type: 'box',
          yMin: zones.bounds[zone - 1],
          yMax: zone === ZONE_COUNT ? yMax : zones.bounds[zone],
          backgroundColor: withAlpha(color(HEART_RATE_ZONE_CHART_COLORS[zone]), 0.18),
          borderWidth: 0,
          drawTime: 'beforeDatasetsDraw',
        }
      }
    }
    return {
      data: {
        datasets: [
          {
            label: 'Пульс',
            data: points,
            borderColor: color('var(--les-fg)'),
            borderWidth: 1.5,
            pointRadius: 0,
            spanGaps: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false as const,
        parsing: false as const,
        scales: {
          x: {
            type: 'linear' as const,
            min: 0,
            title: { display: true, text: 'мин' },
          },
          y: { min: yMin, max: yMax, title: { display: true, text: 'уд/мин' } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items: { parsed: { x: number | null } }[]) => formatTime(Math.round((items[0]?.parsed.x ?? 0) * 60)),
              label: (item: { parsed: { y: number | null } }) => `${item.parsed.y} уд/мин`,
            },
          },
          annotation: { annotations },
          zoom: { zoom: { wheel: { enabled: false }, pinch: { enabled: false } }, pan: { enabled: false } },
        },
      },
    }
  }, [samples, zones, color])

  if (samples.length < 2) return null
  return (
    <div className="h-56 w-full">
      <Line data={data} options={options} />
    </div>
  )
}

function formatZoneDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return minutes > 0 ? `${minutes} мин` : `${seconds} с`
}

/**
 * Время в зонах: горизонтальные полосы с минутами и процентами; secondsByZone[0] — ниже зон. Без зон профиля
 * (`zones = null`, ручные зоны этапа 4е) — без диапазонов пульса.
 */
export function TimeInZones({ secondsByZone, zones }: { secondsByZone: number[]; zones: HeartRateZones | null }) {
  const total = Math.max(1, secondsByZone.reduce((a, b) => a + b, 0))
  const order = [5, 4, 3, 2, 1, 0].filter((zone) => zone !== 0 || secondsByZone[0] > 0)
  return (
    <div className="flex flex-col gap-2">
      {order.map((zone) => {
        const seconds = secondsByZone[zone] ?? 0
        const percent = Math.round((seconds / total) * 100)
        return (
          <div key={zone} className="flex flex-col gap-1">
            <div className="flex justify-between text-sm text-fg">
              <span>
                {HEART_RATE_ZONE_LABELS[zone]}
                {zones ? ` · ${zoneRange(zones, zone)}` : ''}
              </span>
              <span className="tabular-nums">
                {formatZoneDuration(seconds)} · {percent} %
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-surface-variant">
              <div className="h-full rounded-full" style={{ width: `${(seconds / total) * 100}%`, backgroundColor: HEART_RATE_ZONE_CHART_COLORS[zone] }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}
