import { useState } from 'react'
import { FormDialog } from '../../components/FormDialog'
import { LabeledSelect } from '../../components/LabeledSelect'
import { STANDARD_GROUP_TITLES } from '../../lib/standardGroups'
import { useHasChanges } from '../../lib/useHasChanges'
import { NO_DISTANCE_KEY } from './types'

interface StandardGroupsDialogProps {
  /** Пары [ключ дистанции, название]; непустой список. */
  distanceOptions: [string, string][]
  /** Названия уже созданных групп — их нельзя отметить повторно. */
  existingTitles: string[]
  /** Предлагаемые группы; у лабиринта — LABYRINTH_GROUP_TITLES, все отмечены сразу. */
  titles?: string[]
  preselectAll?: boolean
  /** Лабиринт: дистанции — по заходам, выбора дистанции по умолчанию нет. */
  distancesByRuns?: boolean
  onDismiss: () => void
  onConfirm: (titles: string[], defaultDistanceKey: string) => void
}

/**
 * «Добавить стандартные группы»: отметить группы из стандартного набора и дистанцию по умолчанию.
 * Пол и возраст выводятся из названия, дистанция — по совпадению названий, иначе выбранная.
 * Аналог Android — `StandardGroupsDialog.kt`.
 */
export function StandardGroupsDialog({
  distanceOptions,
  existingTitles,
  titles = STANDARD_GROUP_TITLES,
  preselectAll = false,
  distancesByRuns = false,
  onDismiss,
  onConfirm,
}: StandardGroupsDialogProps) {
  const existing = new Set(existingTitles.map((t) => t.trim().toLowerCase()))
  const available = titles.filter((t) => !existing.has(t.toLowerCase()))
  const [selected, setSelected] = useState<Set<string>>(() => (preselectAll ? new Set(available) : new Set()))
  const [defaultDistanceKey, setDefaultDistanceKey] = useState(distanceOptions[0]?.[0] ?? NO_DISTANCE_KEY)
  const [error, setError] = useState<string | null>(null)

  function handleSave() {
    if (selected.size === 0) {
      setError('Отметьте хотя бы одну группу')
      return null
    }
    return () =>
      onConfirm(
        titles.filter((t) => selected.has(t)),
        distancesByRuns ? NO_DISTANCE_KEY : defaultDistanceKey,
      )
  }

  function toggle(title: string) {
    setError(null)
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(title)) next.delete(title)
      else next.add(title)
      return next
    })
  }

  const hasChanges = useHasChanges([[...selected].sort(), defaultDistanceKey])

  return (
    <FormDialog
      title="Стандартные группы"
      hasChanges={hasChanges}
      onSave={handleSave}
      onClose={onDismiss}
      error={error}
      canSave={selected.size > 0}
      saveLabel={`Добавить (${selected.size})`}
      guardsNavigation={false}
    >
      <div className="flex gap-3 text-sm">
        <button type="button" onClick={() => setSelected(new Set(available))} className="text-primary">
          Все
        </button>
        <button type="button" onClick={() => setSelected(new Set())} className="text-primary">
          Снять
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {available.map((title) => (
          <button
            key={title}
            type="button"
            onClick={() => toggle(title)}
            className={`rounded-full border px-3 py-1 text-sm ${
              selected.has(title) ? 'border-primary bg-primary text-on-primary' : 'border-outline text-fg'
            }`}
          >
            {title}
          </button>
        ))}
      </div>
      <p className="text-xs text-on-surface-variant">
        Пол и возраст заполнятся по названию: Ж14 — до 14 лет, М35 — 35 лет и старше, М21 — без ограничения.
      </p>
      {distancesByRuns ? (
        <p className="text-xs text-on-surface-variant">Дистанции групп назначаются по заходам — на вкладке «Заходы».</p>
      ) : distanceOptions.length > 0 ? (
        <>
          <LabeledSelect
            label="Дистанция по умолчанию"
            value={defaultDistanceKey}
            options={[[NO_DISTANCE_KEY, 'Не назначена'], ...distanceOptions]}
            onChange={setDefaultDistanceKey}
          />
          <p className="text-xs text-on-surface-variant">
            Если дистанция называется так же, как группа (например, «М21»), группа получит её.
          </p>
        </>
      ) : (
        <p className="text-xs text-on-surface-variant">Дистанций пока нет — группы будут без дистанции.</p>
      )}
    </FormDialog>
  )
}
