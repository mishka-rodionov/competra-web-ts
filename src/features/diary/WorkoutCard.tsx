import { toLocaleDateString } from '../../lib/dateUtils'
import type { Workout } from '../../types/workout'
import { deviceSourceShortLabel, formatDistanceKm, formatWorkoutDuration, isDeviceSource, sportColor, sportTypeLabel } from './labels'

/** Метка вида спорта: выполненная — закрашенный кружок, запланированная — контур того же цвета (как на Android). */
export function SportMark({ sportType, planned, size = 10 }: { sportType: string; planned: boolean; size?: number }) {
  const color = sportColor(sportType)
  return (
    <span
      className="inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, backgroundColor: planned ? 'transparent' : color, border: planned ? `2px solid ${color}` : undefined }}
    />
  )
}

/** Карточка тренировки — в списке по неделям и под календарём. */
export function WorkoutCard({ workout, onClick }: { workout: Workout; onClick: () => void }) {
  const dateMillis = workout.startedAt ?? workout.scheduledDate
  const parts = [
    workout.distanceMeters != null ? formatDistanceKm(workout.distanceMeters) : null,
    workout.durationSeconds != null ? formatWorkoutDuration(workout.durationSeconds) : null,
  ].filter((v): v is string => v != null)

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-lg border border-outline-variant bg-surface p-4 text-left"
    >
      <SportMark sportType={workout.sportType} planned={workout.status === 'PLANNED'} size={12} />
      <div className="flex flex-1 flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-base font-medium text-fg">
            {sportTypeLabel(workout.sportType)}
            {deviceSourceShortLabel(workout) && (
              <span className="ml-2 text-xs font-normal text-on-surface-variant">{deviceSourceShortLabel(workout)}</span>
            )}
          </span>
          {workout.status === 'PLANNED' && <span className="text-xs font-medium text-primary">Запланировано</span>}
          {workout.status !== 'PLANNED' && isDeviceSource(workout.source) && workout.rpe == null && (
            <span className="text-xs font-medium text-tertiary">без RPE</span>
          )}
        </div>
        {dateMillis != null && <span className="text-sm text-on-surface-variant">{toLocaleDateString(dateMillis)}</span>}
        {parts.length > 0 && <span className="text-sm text-on-surface-variant">{parts.join(' · ')}</span>}
      </div>
    </button>
  )
}
