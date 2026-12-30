import type { WorkoutLap } from '../../types/workout'

/** «4:05», «1:02:10». */
function formatLapTime(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m)
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`
}

/**
 * Круги тренировки (`workout_laps`, этап 4а): №, время, дистанция, темп (у велосипеда — скорость) и средний пульс.
 * Ручной круг (кнопкой на часах) помечен «•». Как `LapsTable` на Android.
 */
export function LapsTable({ laps, sportType }: { laps: WorkoutLap[]; sportType: string }) {
  if (laps.length === 0) return null
  const cycling = sportType === 'CYCLING'
  return (
    <div className="mt-2 flex flex-col gap-2 rounded-lg border border-outline-variant bg-surface p-4">
      <h2 className="text-base font-medium text-fg">Круги</h2>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-on-surface-variant">
          <tr>
            <th className="text-left font-normal">№</th>
            <th className="text-right font-normal">Время</th>
            <th className="text-right font-normal">Км</th>
            <th className="text-right font-normal">{cycling ? 'км/ч' : 'Темп'}</th>
            <th className="text-right font-normal">Пульс</th>
          </tr>
        </thead>
        <tbody className="text-fg">
          {laps.map((lap) => {
            const pace = lap.avgPaceSecPerKm ?? null
            return (
              <tr key={lap.lapIndex} className="border-t border-outline-variant">
                <td className="py-1">
                  {lap.lapIndex + 1}
                  {lap.isManual ? ' •' : ''}
                </td>
                <td className="py-1 text-right">{formatLapTime(Math.max(0, lap.endOffsetSeconds - lap.startOffsetSeconds))}</td>
                <td className="py-1 text-right">
                  {lap.distanceMeters != null ? (lap.distanceMeters / 1000).toFixed(2).replace('.', ',') : '—'}
                </td>
                <td className="py-1 text-right">
                  {pace == null || pace <= 0
                    ? '—'
                    : cycling
                      ? (3600 / pace).toFixed(1).replace('.', ',')
                      : formatLapTime(pace)}
                </td>
                <td className="py-1 text-right">{lap.avgHeartRate ?? '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {laps.some((l) => l.isManual) && <p className="text-xs text-on-surface-variant">• — круг отмечен кнопкой</p>}
    </div>
  )
}
