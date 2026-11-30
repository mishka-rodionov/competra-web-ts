import { useMemo } from 'react'
import { today } from '../../lib/diaryStats'
import { formSnapshot, freshnessZone } from '../../lib/trainingForm'
import type { Workout } from '../../types/workout'
import { FRESHNESS_COLORS, formCardText } from './formFormat'

/** Карточка формы на главной «Дневника»: «Форма 412 · свежесть −12 % (развивающая)» (этап 3б). */
export function FormCard({ workouts, onOpen }: { workouts: Workout[]; onOpen: () => void }) {
  const form = useMemo(() => formSnapshot(workouts, today(), 1).today, [workouts])
  if (!form) return null
  const zone = freshnessZone(form)
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mx-4 mt-3 flex items-center gap-2 rounded-lg border border-outline-variant bg-surface px-4 py-3 text-left"
    >
      {zone && <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: FRESHNESS_COLORS[zone] }} />}
      <span className="flex-1 text-sm text-fg">{formCardText(form)}</span>
      <span className="text-sm text-primary">Подробнее</span>
    </button>
  )
}
