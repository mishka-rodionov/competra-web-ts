import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import { TrackMapView, type TrackMapLine } from '../components/TrackMapView'
import { useWorkout } from '../features/diary/hooks'
import { formatDistanceKm } from '../features/diary/labels'
import { useUserProfile } from '../features/profile/hooks'
import { formatTime } from '../lib/dateUtils'
import {
  HEART_RATE_COLOR_STEPS,
  HEART_RATE_ZONE_COLORS,
  HeartRateCodec,
  heartRateLevelColor,
  heartRateTrackColoring,
  heartRateZones,
  type HeartRateSample,
  type HeartRateZones,
} from '../lib/heartRate'
import { SPEED_CASING_COLOR, speedColor } from '../lib/liveTrackColors'
import { TrackCodec, type TrackPoint } from '../lib/trackCodec'
import { SPEED_COLOR_STEPS, speedProfile } from '../lib/trackSpeed'

type ColorMode = 'speed' | 'heartRate'

/** Серый — у точки нет пульса рядом. */
const NO_DATA_COLOR = '#9E9E9E'

/** Линии трека по скорости — тот же расчёт, что у треков соревнований и на Android. */
function speedLines(points: TrackPoint[]): TrackMapLine[] | null {
  const profile = speedProfile({
    sessionId: 'workout',
    participantId: 'workout',
    displayName: '',
    groupName: null,
    startNumber: null,
    status: 'FINISHED',
    startedAt: points[0]?.timestampMs ?? 0,
    lastPointAt: points[points.length - 1]?.timestampMs ?? null,
    points: points.map((p) => ({ t: p.timestampMs, lat: p.lat, lon: p.lon })),
  })
  if (!profile) return null
  return [
    { points, color: SPEED_CASING_COLOR, weight: 8 },
    ...profile.chunks.map((chunk) => ({
      points: chunk.points.map((p) => ({ lat: p.lat, lon: p.lon, timestampMs: p.t })),
      color: speedColor(chunk.level, SPEED_COLOR_STEPS),
      weight: 5,
    })),
  ]
}

function heartRateLines(points: TrackPoint[], samples: HeartRateSample[], zones: HeartRateZones | null): TrackMapLine[] | null {
  const coloring = heartRateTrackColoring(points, samples, zones)
  if (!coloring) return null
  return [
    { points, color: SPEED_CASING_COLOR, weight: 8 },
    ...coloring.chunks.map((chunk) => ({
      points: chunk.points,
      color:
        chunk.level == null ? NO_DATA_COLOR : coloring.byZones ? HEART_RATE_ZONE_COLORS[chunk.level] : heartRateLevelColor(chunk.level),
      weight: 5,
    })),
  ]
}

export function WorkoutTrackPage() {
  const { id } = useParams<{ id: string }>()
  const workoutId = Number(id)
  const navigate = useNavigate()
  const { data: workout, isLoading, isError, error } = useWorkout(workoutId)
  const { data: profile } = useUserProfile()
  const [mode, setMode] = useState<ColorMode>('speed')

  const startedAtMs = workout?.startedAt ?? workout?.scheduledDate ?? 0
  const points = useMemo(() => (workout ? TrackCodec.decode(startedAtMs, workout.trackEncoded) : []), [workout, startedAtMs])
  const samples = useMemo(
    () => (workout ? HeartRateCodec.decode(workout.startedAt ?? 0, workout.heartRateEncoded) : []),
    [workout],
  )
  const zones = useMemo(
    () => heartRateZones(profile?.maxHeartRate, profile?.restingHeartRate, profile?.birthDate),
    [profile],
  )
  // Без пульса — одна линия, как раньше; с пульсом — переключатель «Скорость» / «Пульс».
  const lines = useMemo(() => {
    if (samples.length === 0 || points.length < 2) return undefined
    return (mode === 'speed' ? speedLines(points) : heartRateLines(points, samples, zones)) ?? undefined
  }, [mode, points, samples, zones])

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <header className="flex items-center gap-2 border-b border-outline-variant px-2 py-3">
        <button type="button" onClick={() => navigate(-1)} aria-label="Назад" className="px-2 text-xl">
          ←
        </button>
        <h1 className="text-lg font-medium">Трек тренировки</h1>
      </header>

      {isLoading ? (
        <Loading />
      ) : isError || !workout ? (
        <ErrorMessage message={isError ? (error as Error).message : 'Тренировка не найдена'} />
      ) : (
        <div className="flex flex-1 flex-col gap-3 p-4">
          <div className="rounded-lg border border-outline-variant bg-surface p-4">
            <p className="text-base text-fg">
              {[
                workout.distanceMeters != null ? formatDistanceKm(workout.distanceMeters) : null,
                workout.durationSeconds != null ? formatTime(workout.durationSeconds) : null,
                workout.elevationGainMeters != null ? `+${workout.elevationGainMeters} м` : null,
                workout.avgHeartRate != null ? `♥ ${workout.avgHeartRate} уд/мин` : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'Нет данных'}
            </p>
          </div>
          {samples.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex gap-2">
                {(['speed', 'heartRate'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`rounded-full border px-3 py-1 text-sm ${mode === m ? 'border-primary bg-primary text-on-primary' : 'border-outline text-fg'}`}
                  >
                    {m === 'speed' ? 'Скорость' : 'Пульс'}
                  </button>
                ))}
              </div>
              <TrackLegend mode={mode} zones={zones} samples={samples} />
            </div>
          )}
          <div className="flex min-h-80 flex-1 overflow-hidden rounded-lg border border-outline-variant">
            <TrackMapView points={points} lines={lines} />
          </div>
        </div>
      )}
    </div>
  )
}

function GradientBar({ colors, left, right }: { colors: string[]; left: string; right: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="h-2 w-40 rounded" style={{ background: `linear-gradient(to right, ${colors.join(', ')})` }} />
      <div className="flex w-40 justify-between text-xs text-on-surface-variant">
        <span>{left}</span>
        <span>{right}</span>
      </div>
    </div>
  )
}

function TrackLegend({ mode, zones, samples }: { mode: ColorMode; zones: HeartRateZones | null; samples: HeartRateSample[] }) {
  if (mode === 'speed') {
    const colors = Array.from({ length: SPEED_COLOR_STEPS }, (_, i) => speedColor(i, SPEED_COLOR_STEPS))
    return <GradientBar colors={colors} left="медленнее" right="быстрее" />
  }
  if (zones) {
    return (
      <div className="flex items-center gap-2 text-xs text-fg">
        {[1, 2, 3, 4, 5].map((zone) => (
          <span key={zone} className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: HEART_RATE_ZONE_COLORS[zone] }} />Z{zone}
          </span>
        ))}
      </div>
    )
  }
  const colors = Array.from({ length: HEART_RATE_COLOR_STEPS }, (_, i) => heartRateLevelColor(i))
  const bpms = samples.map((s) => s.bpm)
  return <GradientBar colors={colors} left={`${Math.min(...bpms)}`} right={`${Math.max(...bpms)} уд/мин`} />
}
