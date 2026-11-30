import { useState } from 'react'
import { analytics } from '../../lib/analytics/analytics'
import { AnalyticsEvents } from '../../lib/analytics/events'
import { linkedWorkouts } from '../../lib/diaryPlan'
import { addDays } from '../../lib/diaryStats'
import { copyableSessions, scaleFor, sessionsFromTemplate, templateVolumeSeconds, type WeekCopyMode } from '../../lib/weekPlanning'
import type { PlannedSession } from '../../types/plannedSession'
import type { TrainingBlock } from '../../types/season'
import type { Workout } from '../../types/workout'
import { formatTotalDuration } from './diaryFormat'
import { useApplyPlanChange, usePlanTemplates } from './hooks'
import { ModeChips } from './WeekPlanDialogs'

/**
 * «Заполнить блок из шаблона» (этап 3д): все недели блока сразу, длительности — под цель блока
 * (`цель / объём шаблона`, округление до 5 минут).
 */
export function BlockTemplateFill({
  block,
  sessions,
  workouts,
}: {
  block: TrainingBlock
  sessions: PlannedSession[]
  workouts: Workout[]
}) {
  const { data: templates } = usePlanTemplates()
  const apply = useApplyPlanChange()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<WeekCopyMode>('append')
  const [message, setMessage] = useState<string | null>(null)

  async function fill(templateId: number) {
    const template = templates?.find((t) => t.id === templateId)
    if (!template) return
    const scale = scaleFor(template, block.targetWeeklyDurationSeconds)
    const mondays: string[] = []
    for (let m = block.startDate; m <= block.endDate; m = addDays(m, 7)) mondays.push(m)
    const linked = new Set(linkedWorkouts(workouts).keys())
    const toDelete = mode === 'replace' ? mondays.flatMap((m) => copyableSessions(sessions, m)).filter((s) => !linked.has(s.id)) : []
    const created = await apply(mondays.flatMap((m) => sessionsFromTemplate(template, m, scale)), toDelete)
    analytics.trackEvent(AnalyticsEvents.diaryTemplateApplied('block', created))
    setMessage(`Добавлено плановых: ${created}`)
    setOpen(false)
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-outline-variant p-2">
      <button type="button" className="text-left text-sm text-primary" onClick={() => setOpen(!open)}>
        Заполнить блок из шаблона
      </button>
      {message && <span className="text-sm">{message}</span>}
      {open && (
        <>
          <ModeChips mode={mode} onChange={setMode} />
          <span className="text-xs text-on-surface-variant">
            Длительности подстраиваются под сохранённую цель недели блока (округление до 5 минут).
          </span>
          {(templates ?? []).length === 0 && <span className="text-sm">Шаблонов пока нет</span>}
          {(templates ?? []).map((t) => (
            <button key={t.id} type="button" className="text-left text-sm text-fg" onClick={() => fill(t.id)}>
              {t.title} · {formatTotalDuration(templateVolumeSeconds(t))}
            </button>
          ))}
        </>
      )}
    </div>
  )
}
