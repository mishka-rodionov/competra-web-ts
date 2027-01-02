import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { seasonRepository } from '../../api/seasonRepository'
import { FormDialog } from '../../components/FormDialog'
import { analytics } from '../../lib/analytics/analytics'
import { AnalyticsEvents } from '../../lib/analytics/events'
import { useHasChanges } from '../../lib/useHasChanges'

export interface SeasonDraft {
  id: number | null
  title: string
  startDate: string
  endDate: string
  goal: string
}

/** Новый сезон или правка: название, даты, цель. */
export function SeasonDialog({
  initial,
  onClose,
  onSaved,
}: {
  initial: SeasonDraft
  onClose: () => void
  onSaved: (seasonId: number | null) => void
}) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const areDatesWrong = draft.endDate < draft.startDate

  function patch(p: Partial<SeasonDraft>) {
    setDraft((prev) => ({ ...prev, ...p }))
    setError(null)
  }

  async function save() {
    if (!draft.title.trim()) {
      setError('Укажите название')
      return null
    }
    if (areDatesWrong) return null
    setSaving(true)
    setError(null)
    const result = await seasonRepository.saveSeason({
      seasonId: draft.id,
      title: draft.title.trim(),
      startDate: draft.startDate,
      endDate: draft.endDate,
      goal: draft.goal.trim() || null,
    })
    setSaving(false)
    if (result.kind === 'error') {
      setError(result.message)
      return null
    }
    analytics.trackEvent(AnalyticsEvents.diarySeasonSaved(draft.id == null))
    return () => {
      onSaved(result.data[0]?.id ?? null)
      queryClient.invalidateQueries({ queryKey: ['seasons'] })
    }
  }

  return (
    <FormDialog
      title={draft.id == null ? 'Новый сезон' : 'Сезон'}
      hasChanges={useHasChanges(draft)}
      onSave={save}
      onClose={onClose}
      saving={saving}
      error={error}
      fieldError={areDatesWrong ? 'Конец сезона раньше начала' : null}
    >
      <input
        value={draft.title}
        onChange={(e) => patch({ title: e.target.value })}
        className="rounded-md border border-outline bg-surface px-3 py-2"
        placeholder="Название"
      />
      <label className="flex flex-col gap-1 text-sm text-on-surface-variant">
        С
        <input
          type="date"
          value={draft.startDate}
          onChange={(e) => e.target.value && patch({ startDate: e.target.value })}
          className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-on-surface-variant">
        По
        <input
          type="date"
          value={draft.endDate}
          onChange={(e) => e.target.value && patch({ endDate: e.target.value })}
          className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
        />
      </label>
      <input
        value={draft.goal}
        onChange={(e) => patch({ goal: e.target.value })}
        className="rounded-md border border-outline bg-surface px-3 py-2"
        placeholder="Цель, например «ЧР по спринту, топ-10»"
      />
      {areDatesWrong && <span className="text-sm text-error">Конец сезона раньше начала</span>}
    </FormDialog>
  )
}
