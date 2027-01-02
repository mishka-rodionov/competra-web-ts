import { useState } from 'react'
import { distanceRepository } from '../../api/distanceRepository'
import { FormDialog } from '../../components/FormDialog'
import { LabeledSelect } from '../../components/LabeledSelect'
import {
  distanceFormatFields,
  distanceFormatOption,
  distanceFormatOptions,
  distanceOptionFormat,
  formatRanksByScore,
  INHERIT_FORMAT,
  type CourseFormat,
} from '../../lib/courseFormat'
import { useHasChanges } from '../../lib/useHasChanges'
import type { Distance } from '../../types/distance'

interface DistanceFormatDialogProps {
  distance: Distance
  /** Формат соревнования по умолчанию. */
  competitionFormat: CourseFormat
  onDismiss: () => void
  onSaved: () => void
}

/**
 * Формат уже сохранённой дистанции (например, импортированной из IOF XML). Вариант, совпадающий с
 * форматом соревнования, сохраняется как «как у соревнования». Остальные поля уходят как есть;
 * карта и координаты не передаются — сервер их не трогает. Сервер пересчитывает места групп этой
 * дистанции.
 */
export function DistanceFormatDialog({ distance, competitionFormat, onDismiss, onSaved }: DistanceFormatDialogProps) {
  const [option, setOption] = useState(distanceFormatOption(distance, competitionFormat))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const fields = distanceFormatFields(option, competitionFormat)
  const format = distanceOptionFormat(option)

  async function handleSave() {
    setSaving(true)
    setError(null)
    const result = await distanceRepository.saveDistances([
      {
        distanceId: distance.id,
        competitionId: distance.competitionId,
        name: distance.name,
        lengthMeters: distance.lengthMeters,
        climbMeters: distance.climbMeters,
        controlsCount: distance.controlsCount,
        description: distance.description ?? '',
        controlPoints: distance.controlPoints,
        finishControlPoint: distance.finishControlPoint,
        startControlPoint: distance.startControlPoint,
        direction: fields.direction ?? INHERIT_FORMAT,
        byChoiceMode: fields.byChoiceMode ?? INHERIT_FORMAT,
      },
    ])
    setSaving(false)
    if (result.kind === 'success') return onSaved
    setError(result.message)
    return null
  }

  const hasChanges = useHasChanges(option)

  return (
    <FormDialog
      title={`Формат: ${distance.name ?? 'дистанция'}`}
      hasChanges={hasChanges}
      onSave={handleSave}
      onClose={onDismiss}
      saving={saving}
      savingLabel="Сохраняю…"
      error={error}
    >
      <LabeledSelect
        label="Формат дистанции"
        value={option}
        options={distanceFormatOptions(option)}
        onChange={setOption}
      />
      <span className="text-xs text-on-surface-variant">
        {formatRanksByScore(format)
          ? 'Места — по сумме баллов. Баллы КП задаются в Mapper (IOF XML) или при создании дистанции'
          : 'Места — по времени'}
        . Результаты групп этой дистанции пересчитаются.
      </span>
    </FormDialog>
  )
}
