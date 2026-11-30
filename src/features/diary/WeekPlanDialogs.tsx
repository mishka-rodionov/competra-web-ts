import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { planTemplateRepository } from '../../api/planTemplateRepository'
import { analytics } from '../../lib/analytics/analytics'
import { AnalyticsEvents } from '../../lib/analytics/events'
import { linkedWorkouts } from '../../lib/diaryPlan'
import { addDays } from '../../lib/diaryStats'
import {
  copyWeek,
  copyableSessions,
  sessionsFromTemplate,
  templateFromWeek,
  templateVolumeSeconds,
  type WeekCopyMode,
} from '../../lib/weekPlanning'
import type { PlannedSession } from '../../types/plannedSession'
import type { Workout } from '../../types/workout'
import { formatTotalDuration } from './diaryFormat'
import { useApplyPlanChange, usePlanTemplates } from './hooks'

type Step = 'menu' | 'copy' | 'save' | 'fill'

function weekTitle(monday: string): string {
  return `неделю с ${new Date(`${monday}T12:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}`
}

export function ModeChips({ mode, onChange }: { mode: WeekCopyMode; onChange: (m: WeekCopyMode) => void }) {
  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm ${active ? 'border-primary bg-primary text-on-primary' : 'border-outline text-fg'}`
  return (
    <div className="flex flex-wrap gap-1.5">
      <button type="button" className={chip(mode === 'replace')} onClick={() => onChange('replace')}>
        Заменить план недели
      </button>
      <button type="button" className={chip(mode === 'append')} onClick={() => onChange('append')}>
        Добавить к плану
      </button>
    </div>
  )
}

/** «Неделя…» в календаре (этап 3д): копировать неделю, сохранить как шаблон, заполнить из шаблона. */
export function WeekPlanDialogs({
  monday,
  sessions,
  workouts,
  onClose,
}: {
  monday: string
  sessions: PlannedSession[]
  workouts: Workout[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const { data: templates } = usePlanTemplates()
  const apply = useApplyPlanChange()
  const [step, setStep] = useState<Step>('menu')
  const [target, setTarget] = useState(addDays(monday, 7))
  const [mode, setMode] = useState<WeekCopyMode>('replace')
  const [title, setTitle] = useState(
    `Неделя ${new Date(`${monday}T12:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}`,
  )
  const linked = new Set(linkedWorkouts(workouts).keys())

  async function doCopy() {
    const change = copyWeek(sessions, monday, target, mode, linked)
    const created = await apply(change.toCreate, change.toDelete)
    analytics.trackEvent(AnalyticsEvents.diaryWeekCopied(mode, created))
    onClose()
  }

  async function doSave() {
    const result = await planTemplateRepository.save({ planTemplateId: null, title: title.trim(), sessions: templateFromWeek(sessions, monday) })
    if (result.kind === 'success') await queryClient.invalidateQueries({ queryKey: ['plan-templates'] })
    onClose()
  }

  async function doFill(templateId: number) {
    const template = templates?.find((t) => t.id === templateId)
    if (!template) return
    const toDelete = mode === 'replace' ? copyableSessions(sessions, monday).filter((s) => !linked.has(s.id)) : []
    const created = await apply(sessionsFromTemplate(template, monday), toDelete)
    analytics.trackEvent(AnalyticsEvents.diaryTemplateApplied('week', created))
    onClose()
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-fg/40 p-4" onClick={onClose}>
      <div className="flex w-full max-w-sm flex-col gap-3 rounded-lg bg-surface p-4" onClick={(e) => e.stopPropagation()}>
        {step === 'menu' && (
          <>
            <h3 className="text-lg font-medium text-fg">Неделя с {new Date(`${monday}T12:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</h3>
            <button type="button" className="text-left text-fg" onClick={() => setStep('copy')}>
              Копировать неделю…
            </button>
            <button type="button" className="text-left text-fg" onClick={() => setStep('save')}>
              Сохранить неделю как шаблон
            </button>
            <button
              type="button"
              className="text-left text-fg"
              onClick={() => {
                setMode('append')
                setStep('fill')
              }}
            >
              Заполнить из шаблона
            </button>
          </>
        )}
        {step === 'copy' && (
          <>
            <h3 className="text-lg font-medium text-fg">Копировать {weekTitle(monday)}</h3>
            <div className="flex items-center gap-2">
              <button type="button" className="px-2" onClick={() => setTarget(addDays(target, -7))}>
                ‹
              </button>
              <span className="flex-1 text-center text-sm">На {weekTitle(target)}</span>
              <button type="button" className="px-2" onClick={() => setTarget(addDays(target, 7))}>
                ›
              </button>
            </div>
            <ModeChips mode={mode} onChange={setMode} />
            <p className="text-xs text-on-surface-variant">Старты из Competra, пропуски и привязки не копируются.</p>
            <button
              type="button"
              disabled={target === monday}
              onClick={doCopy}
              className="rounded-md bg-primary px-4 py-2 text-sm text-on-primary disabled:opacity-50"
            >
              Копировать
            </button>
          </>
        )}
        {step === 'save' && (
          <>
            <h3 className="text-lg font-medium text-fg">Сохранить как шаблон</h3>
            <input
              value={title}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например, «Базовая неделя 6 ч»"
              className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
            />
            <button
              type="button"
              disabled={!title.trim()}
              onClick={doSave}
              className="rounded-md bg-primary px-4 py-2 text-sm text-on-primary disabled:opacity-50"
            >
              Сохранить
            </button>
          </>
        )}
        {step === 'fill' && (
          <>
            <h3 className="text-lg font-medium text-fg">Заполнить {weekTitle(monday)}</h3>
            <ModeChips mode={mode} onChange={setMode} />
            {(templates ?? []).length === 0 && <p className="text-sm">Шаблонов пока нет — сохраните неделю как шаблон.</p>}
            {(templates ?? []).map((t) => (
              <button key={t.id} type="button" className="text-left text-fg" onClick={() => doFill(t.id)}>
                {t.title} · {t.sessions.length} трен. · {formatTotalDuration(templateVolumeSeconds(t))}
              </button>
            ))}
          </>
        )}
        <button type="button" onClick={onClose} className="rounded-md border border-outline px-4 py-2 text-sm text-fg">
          Закрыть
        </button>
      </div>
    </div>
  )
}
