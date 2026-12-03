import { useEffect, useState } from 'react'
import { analytics } from '../../lib/analytics/analytics'
import { AnalyticsEvents } from '../../lib/analytics/events'
import type { Workout } from '../../types/workout'
import { validateManualZones } from '../../lib/diaryZones'
import { useRaceResults, useSaveWorkoutPatch } from './hooks'
import { RpePicker } from './PlanViews'
import { ManualZonesInput } from './ZonesViews'
import { EMPTY_MANUAL_ZONE_INPUTS, manualZoneSecondsOf } from './zonesFormat'

/** Показанные шторки RPE тренировок-стартов — один раз на тренировку (этап 3в). */
const PROMPTED_KEY = 'diaryPromptedRaceWorkouts'
/** Шторка — только у тренировок-стартов не старше двух недель. */
const RACE_PROMPT_DAYS = 14

function loadPrompted(): number[] {
  try {
    return JSON.parse(localStorage.getItem(PROMPTED_KEY) ?? '[]') as number[]
  } catch {
    return []
  }
}

/**
 * «Как тяжело было на старте «…»?» — для тренировки-старта, которую сервер создал из результатов соревнования и у
 * которой ещё нет RPE. Как на Android: один раз на тренировку, «Пропустить» тоже закрывает навсегда.
 */
export function RaceRpePrompt({ workouts }: { workouts: Workout[] }) {
  const { data: raceResults } = useRaceResults()
  const savePatch = useSaveWorkoutPatch()
  // Закрытые в этом визите; показанные раньше — в localStorage.
  const [closed, setClosed] = useState<Set<number>>(() => new Set(loadPrompted()))
  const [rpe, setRpe] = useState<number | null>(null)
  // Время по зонам (этап 4е) — раскрывается кнопкой, только у тренировки без пульса.
  const [zonesOpen, setZonesOpen] = useState(false)
  const [zoneInputs, setZoneInputs] = useState<string[]>(EMPTY_MANUAL_ZONE_INPUTS)
  const [zonesError, setZonesError] = useState<string | null>(null)
  const [since] = useState(() => Date.now() - RACE_PROMPT_DAYS * 86_400_000)
  const workout =
    workouts.find(
      (w) => w.source === 'COMPETITION' && w.rpe == null && !closed.has(w.id) && (w.startedAt ?? 0) >= since,
    ) ?? null

  useEffect(() => {
    if (!workout) return
    try {
      localStorage.setItem(PROMPTED_KEY, JSON.stringify([...new Set([...loadPrompted(), workout.id])]))
    } catch {
      // Без localStorage шторка может показаться ещё раз — не страшно.
    }
    analytics.trackEvent(AnalyticsEvents.diaryRaceWorkoutRpePrompted())
  }, [workout?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!workout) return null
  const title =
    (workout.sourceCompetitionId && raceResults?.get(workout.sourceCompetitionId)?.competitionTitle) || 'соревнования'

  const canEnterZones = !workout.heartRateEncoded
  const zoneSeconds = canEnterZones && zonesOpen ? manualZoneSecondsOf(zoneInputs) : null

  function close() {
    if (workout) setClosed((prev) => new Set([...prev, workout.id]))
    setRpe(null)
    setZonesOpen(false)
    setZoneInputs(EMPTY_MANUAL_ZONE_INPUTS)
    setZonesError(null)
  }

  /** Проверка введённых зон; ошибка — шторка остаётся открытой. */
  function zonesValid(): boolean {
    if (!workout || !zoneSeconds) return true
    const problem = validateManualZones(zoneSeconds, workout.durationSeconds)
    setZonesError(problem)
    return problem == null
  }

  async function save() {
    if (!workout || rpe == null || !zonesValid()) return
    const patch = zoneSeconds ? { rpe, manualZoneSeconds: zoneSeconds } : { rpe }
    if (await savePatch(workout, patch)) {
      analytics.trackEvent(AnalyticsEvents.diaryWorkoutRpeSet(rpe, 'after_save'))
    }
    close()
  }

  /** «Сохранить без оценки» — только время по зонам. */
  async function saveZonesOnly() {
    if (!workout || !zoneSeconds || !zonesValid()) return
    await savePatch(workout, { manualZoneSeconds: zoneSeconds })
    close()
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-fg/40 p-4">
      <div className="flex max-h-full w-full max-w-sm flex-col gap-3 overflow-y-auto rounded-lg bg-surface p-4">
        <h3 className="text-lg font-medium text-fg">Как тяжело было на старте «{title}»?</h3>
        <p className="text-sm text-on-surface-variant">Оценка 1–10 даёт нагрузку старта в форме и статистике.</p>
        <RpePicker value={rpe} onChange={setRpe} />
        {canEnterZones &&
          (zonesOpen ? (
            <ManualZonesInput
              inputs={zoneInputs}
              onChange={(inputs) => {
                setZoneInputs(inputs)
                setZonesError(null)
              }}
              durationSeconds={workout.durationSeconds}
              workoutType={workout.workoutType ?? null}
              error={zonesError}
            />
          ) : (
            <button type="button" onClick={() => setZonesOpen(true)} className="self-start text-sm text-primary">
              Указать время по зонам
            </button>
          ))}
        {zoneSeconds && (
          <button
            type="button"
            onClick={saveZonesOnly}
            className="rounded-md border border-outline px-4 py-2 text-sm text-fg"
          >
            Сохранить без оценки
          </button>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={close}
            className="flex-1 rounded-md border border-outline px-4 py-2 text-sm text-fg"
          >
            Пропустить
          </button>
          <button
            type="button"
            disabled={rpe == null}
            onClick={save}
            className="flex-1 rounded-md bg-primary px-4 py-2 text-sm text-on-primary disabled:opacity-50"
          >
            Сохранить
          </button>
        </div>
      </div>
    </div>
  )
}
