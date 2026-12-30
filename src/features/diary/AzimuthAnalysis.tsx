import type { LatLngBoundsExpression, LatLngExpression } from 'leaflet'
import { useEffect, useMemo, useState } from 'react'
import { Line } from 'react-chartjs-2'
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet'
import { MapInvalidateSize } from '../../components/MapInvalidateSize'
import { RotatedImageOverlay } from '../../components/RotatedImageOverlay'
import { useChartColors, withAlpha } from '../../lib/chartColors'
import '../../lib/chartSetup'
import {
  AzimuthDefaults,
  DEVIATION_LEVEL_COLORS,
  azimuthSummary,
  deviationColoring,
  legProfiles,
  smoothTrack,
  type AzimuthLegResult,
  type AzimuthSummary,
  type CoursePoint,
  type DeviationLevel,
  type LegProfile,
} from '../../lib/azimuth'
import { SPEED_CASING_COLOR } from '../../lib/liveTrackColors'
import { cornersToBounds, distanceMapCorners } from '../../lib/mapCorners'
import { TrackCodec } from '../../lib/trackCodec'
import type { TrainingCourse, Workout } from '../../types/workout'
import { useTrainingCourse } from './hooks'

const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
/** Цвет дистанции — пурпурный, как на спортивной карте и на Android. */
const COURSE_COLOR = '#C2185B'
const HIGHLIGHT_COLOR = '#2962FF'
const BOUNDS_OPTIONS = { padding: [24, 24] as [number, number] }

const MODE_LABELS: Record<string, string> = { BLIND: 'Слепой', CORRIDOR: 'Коридор', COACH: 'Тренер' }

function deviationText(meters: number | null): string {
  if (meters == null) return '—'
  if (meters > 0) return `справа ${meters} м`
  if (meters < 0) return `слева ${Math.abs(meters)} м`
  return '0 м'
}

function angleText(deg: number | null): string {
  if (deg == null) return '—'
  if (deg > 0) return `${deg.toFixed(1).replace('.', ',')}° вправо`
  if (deg < 0) return `${(-deg).toFixed(1).replace('.', ',')}° влево`
  return '0°'
}

function clockText(totalSeconds: number | null): string {
  if (totalSeconds == null) return '—'
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

function lengthText(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)} м` : `${(meters / 1000).toFixed(2).replace('.', ',')} км`
}

/**
 * Разбор азимутной тренировки (спека, раздел 7): карта с перегонами и треком по отклонению,
 * систематический увод, профиль перегона, таблица перегонов. Таблица — из итогов, посчитанных
 * телефоном во время бега; профиль и раскраска пересчитаны из трека тем же алгоритмом, что на Android
 * (`src/lib/azimuth.ts`).
 */
export function AzimuthAnalysis({ workout }: { workout: Workout }) {
  const { data: course, isLoading, isError } = useTrainingCourse(workout.trainingCourseId)
  const legs = useMemo(() => [...(workout.azimuthLegs ?? [])].sort((a, b) => a.legIndex - b.legIndex), [workout.azimuthLegs])
  const corridor = workout.corridorHalfWidthMeters ?? AzimuthDefaults.CORRIDOR_HALF_WIDTH_M
  const summary = useMemo(() => azimuthSummary(legs), [legs])

  const analysis = useMemo(() => {
    if (!course) return null
    const startedAt = workout.startedAt ?? 0
    const smoothed = smoothTrack(TrackCodec.decode(startedAt, workout.trackEncoded))
    const profiles = legProfiles(course.points, legs, smoothed, startedAt)
    const chunks = deviationColoring(smoothed, profiles, corridor)
    return { smoothed, profiles, chunks }
  }, [course, legs, corridor, workout.startedAt, workout.trackEncoded])

  const [selectedLeg, setSelectedLeg] = useState<number | null>(null)
  const selected = selectedLeg ?? analysis?.profiles[0]?.legIndex ?? legs[0]?.legIndex ?? null
  const profile = analysis?.profiles.find((p) => p.legIndex === selected) ?? null

  return (
    <div className="mt-2 flex flex-col gap-3 rounded-lg border border-outline-variant bg-surface p-4">
      <h2 className="text-base font-medium text-fg">Тренировка азимута</h2>
      <p className="text-sm text-on-surface-variant">
        {course?.name ?? 'Дистанция'}
        {workout.azimuthMode ? ` • режим «${MODE_LABELS[workout.azimuthMode] ?? workout.azimuthMode}»` : ''} • коридор ±{corridor} м
      </p>

      {isLoading && <p className="text-sm text-on-surface-variant">Загружаем дистанцию…</p>}
      {isError && <p className="text-sm text-on-surface-variant">Дистанция недоступна — показываем только итоги перегонов.</p>}

      {course && analysis && (
        <>
          <AzimuthMap course={course} chunks={analysis.chunks} smoothedPoints={analysis.smoothed} selectedLeg={selected} />
          <Legend corridor={corridor} />
        </>
      )}

      <SummaryBlock summary={summary} medianAccuracy={workout.medianGpsAccuracyMeters ?? null} />

      {profile && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-medium text-fg">Профиль перегона {legLabel(legs, profile.legIndex)}</h3>
          <ProfileChart profile={profile} corridor={corridor} />
        </div>
      )}

      <h3 className="text-sm font-medium text-fg">Перегоны</h3>
      {legs.length === 0 ? (
        <p className="text-sm text-on-surface-variant">Ни один перегон не начат.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-on-surface-variant">
              <tr>
                <th className="py-1 pr-2 font-normal">Перегон</th>
                <th className="py-1 pr-2 font-normal">Длина</th>
                <th className="py-1 pr-2 font-normal">Время</th>
                <th className="py-1 pr-2 font-normal">Промах у КП</th>
                <th className="py-1 pr-2 font-normal">Угол</th>
                <th className="py-1 pr-2 font-normal">Макс.</th>
                <th className="py-1 pr-2 font-normal">Среднее</th>
                <th className="py-1 pr-2 font-normal">СКО</th>
                <th className="py-1 pr-2 font-normal">Вне коридора</th>
                <th className="py-1 font-normal">Поиск КП</th>
              </tr>
            </thead>
            <tbody>
              {legs.map((leg) => (
                <LegRow key={leg.legIndex} leg={leg} selected={leg.legIndex === selected} onSelect={() => setSelectedLeg(leg.legIndex)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function legLabel(legs: AzimuthLegResult[], legIndex: number): string {
  const leg = legs.find((it) => it.legIndex === legIndex)
  return leg ? `${leg.fromLabel} → ${leg.toLabel}` : String(legIndex + 1)
}

function LegRow({ leg, selected, onSelect }: { leg: AzimuthLegResult; selected: boolean; onSelect: () => void }) {
  const outShare =
    leg.durationSeconds && leg.durationSeconds > 0 && leg.outOfCorridorSeconds != null
      ? ` (${Math.round((leg.outOfCorridorSeconds * 100) / leg.durationSeconds)}%)`
      : ''
  return (
    <tr onClick={onSelect} className={`cursor-pointer border-t border-outline-variant ${selected ? 'bg-secondary-container' : ''}`}>
      <td className="py-1 pr-2 font-medium">
        {leg.fromLabel} → {leg.toLabel}
        {leg.hasPoorGps && <span className="ml-1 text-on-surface-variant" title="Неточный GPS на перегоне">·GPS</span>}
      </td>
      <td className="py-1 pr-2">{leg.lengthMeters} м</td>
      <td className="py-1 pr-2">{clockText(leg.durationSeconds)}</td>
      <td className="py-1 pr-2">{leg.isSkipped ? <span className="text-error">КП пропущен</span> : deviationText(leg.finishMissMeters)}</td>
      <td className="py-1 pr-2">{leg.isSkipped ? '—' : angleText(leg.angularErrorDeg)}</td>
      <td className="py-1 pr-2">{deviationText(leg.maxDeviationMeters)}</td>
      <td className="py-1 pr-2">{deviationText(leg.meanDeviationMeters)}</td>
      <td className="py-1 pr-2">{leg.rmsDeviationMeters != null ? `${leg.rmsDeviationMeters} м` : '—'}</td>
      <td className="py-1 pr-2">
        {clockText(leg.outOfCorridorSeconds)}
        {outShare}
      </td>
      <td className="py-1">{clockText(leg.searchSeconds)}</td>
    </tr>
  )
}

function SummaryBlock({ summary, medianAccuracy }: { summary: AzimuthSummary; medianAccuracy: number | null }) {
  const drift = summary.systematicDriftDeg
  let driftText: string
  if (drift == null) driftText = 'Нужен хотя бы один взятый перегон длиннее 100 м'
  else if (Math.abs(drift) < 0.05) driftText = `Увода нет: в среднем 0° ± ${(summary.driftSpreadDeg ?? 0).toFixed(1).replace('.', ',')}°`
  else
    driftText = `Уводит ${drift > 0 ? 'вправо' : 'влево'} на ${Math.abs(drift).toFixed(1).replace('.', ',')}° ± ${(summary.driftSpreadDeg ?? 0)
      .toFixed(1)
      .replace('.', ',')}° (перегонов: ${summary.driftLegsCount})`
  return (
    <div className="flex flex-col gap-1 text-sm text-fg">
      <h3 className="font-medium">Систематический увод</h3>
      <p className="text-base">{driftText}</p>
      {summary.inCorridorShare != null && <p>В коридоре: {Math.round(summary.inCorridorShare * 100)}% времени</p>}
      <p>Поиск КП: {clockText(summary.totalSearchSeconds)}</p>
      <p>
        Взято КП: {summary.legsCompleted}, пропущено: {summary.legsSkipped}
      </p>
      {summary.hasPoorGps && <p className="text-on-surface-variant">На отмеченных перегонах был неточный GPS — эти отрезки в расчёт не вошли.</p>}
      {medianAccuracy != null && <p className="text-on-surface-variant">Точность GPS (медиана): {Math.round(medianAccuracy)} м</p>}
    </div>
  )
}

function Legend({ corridor }: { corridor: number }) {
  const items: [DeviationLevel, string][] = [
    ['INSIDE', `до ${corridor} м`],
    ['NEAR', `до ${corridor * 2} м`],
    ['FAR', 'дальше'],
    ['NONE', 'поиск КП'],
  ]
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-fg">
      {items.map(([level, label]) => (
        <span key={level} className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: DEVIATION_LEVEL_COLORS[level] }} />
          {label}
        </span>
      ))}
    </div>
  )
}

/** Вписывает в кадр выделенный перегон. */
function FitLeg({ points, legIndex }: { points: CoursePoint[]; legIndex: number | null }) {
  const map = useMap()
  useEffect(() => {
    if (legIndex == null) return
    const a = points[legIndex]
    const b = points[legIndex + 1]
    if (!a || !b) return
    map.fitBounds(
      [
        [a.latitude, a.longitude],
        [b.latitude, b.longitude],
      ],
      { padding: [48, 48], maxZoom: 17 },
    )
  }, [map, points, legIndex])
  return null
}

function AzimuthMap({
  course,
  chunks,
  smoothedPoints,
  selectedLeg,
}: {
  course: TrainingCourse
  chunks: { level: DeviationLevel; points: { lat: number; lon: number }[] }[]
  smoothedPoints: { lat: number; lon: number }[]
  selectedLeg: number | null
}) {
  const corners = distanceMapCorners(course)
  const bounds: LatLngBoundsExpression = corners
    ? cornersToBounds(corners)
    : course.points.length > 1
      ? course.points.map((p): [number, number] => [p.latitude, p.longitude])
      : [
          [course.points[0]?.latitude ?? 0, course.points[0]?.longitude ?? 0],
          [course.points[0]?.latitude ?? 0, course.points[0]?.longitude ?? 0],
        ]
  return (
    <MapContainer bounds={bounds} boundsOptions={BOUNDS_OPTIONS} className="h-96 w-full rounded-md" scrollWheelZoom={false}>
      <MapInvalidateSize bounds={bounds} boundsOptions={BOUNDS_OPTIONS} />
      <TileLayer url={OSM_TILE_URL} attribution={OSM_ATTRIBUTION} />
      {corners && course.mapUrl && <RotatedImageOverlay url={course.mapUrl} corners={corners} />}
      {smoothedPoints.length > 1 && (
        <Polyline
          positions={smoothedPoints.map((p): LatLngExpression => [p.lat, p.lon])}
          pathOptions={{ color: SPEED_CASING_COLOR, weight: 7, lineCap: 'round', interactive: false }}
        />
      )}
      {chunks.map((chunk, i) => (
        <Polyline
          key={`${i}-${chunk.level}`}
          positions={chunk.points.map((p): LatLngExpression => [p.lat, p.lon])}
          pathOptions={{ color: DEVIATION_LEVEL_COLORS[chunk.level], weight: 4, lineCap: 'round', interactive: false }}
        />
      ))}
      {course.points.slice(1).map((to, i) => {
        const from = course.points[i]
        const highlighted = i === selectedLeg
        return (
          <Polyline
            key={`leg-${i}-${highlighted}`}
            positions={[
              [from.latitude, from.longitude],
              [to.latitude, to.longitude],
            ]}
            pathOptions={{ color: highlighted ? HIGHLIGHT_COLOR : COURSE_COLOR, weight: highlighted ? 5 : 3 }}
          />
        )
      })}
      {course.points.map((p, i) => (
        <CircleMarker
          key={`cp-${i}`}
          center={[p.latitude, p.longitude]}
          radius={11}
          pathOptions={{ color: COURSE_COLOR, weight: 3, fillColor: '#ffffff', fillOpacity: 0.6 }}
        >
          <Tooltip permanent direction="center" className="azimuth-point-label">
            {p.label}
          </Tooltip>
        </CircleMarker>
      ))}
      <FitLeg points={course.points} legIndex={selectedLeg} />
    </MapContainer>
  )
}

/** Профиль перегона: d (вверх — справа) от s, полоса коридора ±W, вертикаль — перпендикуляр через КП. */
function ProfileChart({ profile, corridor }: { profile: LegProfile; corridor: number }) {
  const color = useChartColors()
  const { data, options } = useMemo(() => {
    const leg = profile.points.filter((p) => !p.isSearch).map((p) => ({ x: p.progressMeters, y: p.deviationMeters }))
    const lastLeg = leg[leg.length - 1]
    const search = profile.points.filter((p) => p.isSearch).map((p) => ({ x: p.progressMeters, y: p.deviationMeters }))
    const maxD = Math.max(corridor * 2, ...profile.points.map((p) => Math.abs(p.deviationMeters))) * 1.1
    return {
      data: {
        datasets: [
          { label: 'Перегон', data: leg, borderColor: color('var(--les-chart-azimuth-leg)'), borderWidth: 2, pointRadius: 0 },
          { label: 'Поиск КП', data: lastLeg ? [lastLeg, ...search] : search, borderColor: color('var(--les-chart-no-data)'), borderWidth: 1.5, pointRadius: 0 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false as const,
        parsing: false as const,
        scales: {
          x: { type: 'linear' as const, title: { display: true, text: `м по линии (КП — ${lengthText(profile.lengthMeters)})` } },
          y: { min: -maxD, max: maxD, title: { display: true, text: 'м: вверх — справа' } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item: { parsed: { x: number | null; y: number | null } }) =>
                `${Math.round(item.parsed.x ?? 0)} м по линии, ${deviationText(Math.round(item.parsed.y ?? 0))}`,
            },
          },
          annotation: {
            annotations: {
              corridor: {
                type: 'box' as const,
                yMin: -corridor,
                yMax: corridor,
                backgroundColor: withAlpha(color('var(--les-chart-corridor)'), 0.12),
                borderWidth: 0,
                drawTime: 'beforeDatasetsDraw' as const,
              },
              control: {
                type: 'line' as const,
                xMin: profile.lengthMeters,
                xMax: profile.lengthMeters,
                borderColor: color('var(--les-on-surface-variant)'),
                borderWidth: 1,
                borderDash: [6, 4],
              },
            },
          },
          zoom: { zoom: { wheel: { enabled: false }, pinch: { enabled: false } }, pan: { enabled: false } },
        },
      },
    }
  }, [profile, corridor, color])

  if (profile.points.length < 2) return null
  return (
    <div className="h-48 w-full">
      <Line data={data} options={options} />
    </div>
  )
}
