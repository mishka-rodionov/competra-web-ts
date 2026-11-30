import { useEffect, useState } from 'react'
import { analytics } from '../../lib/analytics/analytics'
import { AnalyticsEvents } from '../../lib/analytics/events'
import type { Workout } from '../../types/workout'
import { useRaceResults, useSaveWorkoutPatch } from './hooks'
import { RpePicker } from './PlanViews'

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

  function close() {
    if (workout) setClosed((prev) => new Set([...prev, workout.id]))
    setRpe(null)
  }

  async function save() {
    if (workout && rpe != null && (await savePatch(workout, { rpe }))) {
      analytics.trackEvent(AnalyticsEvents.diaryWorkoutRpeSet(rpe, 'after_save'))
    }
    close()
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-fg/40 p-4">
      <div className="flex w-full max-w-sm flex-col gap-3 rounded-lg bg-surface p-4">
        <h3 className="text-lg font-medium text-fg">Как тяжело было на старте «{title}»?</h3>
        <p className="text-sm text-on-surface-variant">Оценка 1–10 даёт нагрузку старта в форме и статистике.</p>
        <RpePicker value={rpe} onChange={setRpe} />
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
