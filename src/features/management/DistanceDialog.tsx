import { useState } from 'react'
import { formatControlPoints, parseControlPoints } from '../../lib/controlPoints'
import { isMinControls, ranksByScore } from '../../lib/byChoiceMode'
import {
  competitionCourseFormat,
  distanceFormatFields,
  distanceFormatOption,
  distanceFormatOptions,
  distanceOptionFormat,
  formatRanksByScore,
} from '../../lib/courseFormat'
import { FormDialog } from '../../components/FormDialog'
import { LabeledSelect } from '../../components/LabeledSelect'
import { useHasChanges } from '../../lib/useHasChanges'
import { DEFAULT_STATION_CODES } from './dictionaries'
import type { PendingDistance } from './types'

interface DistanceDialogProps {
  /** Направление соревнования по умолчанию; дистанция может задать своё. */
  direction: string
  /** SCORE / MIN_CONTROLS соревнования — в score-О у КП баллы, в «по выбору» с минимумом КП — минимум КП. */
  byChoiceMode: string
  /** Старт по стартовой станции: реальное время старта берётся из отметки на этом КП. */
  isStartCpRequired: boolean
  /** Дистанция для правки; не задана — создаётся новая. */
  initial?: PendingDistance
  /** Система отметки — её стандартные коды станций подставляются в пустые поля старта/финиша. */
  punchingSystem?: string
  onDismiss: () => void
  /** Сохраняет дистанцию; текст ошибки — не удалось, диалог остаётся открытым. */
  onSave: (distance: PendingDistance) => Promise<string | null> | void
  /** Дистанция сохранена — закрыть диалог. */
  onSaved?: () => void
  /** false — в мастере: уход со страницы останавливает сам мастер. */
  guardsNavigation?: boolean
}

export function DistanceDialog({
  direction,
  byChoiceMode,
  isStartCpRequired,
  initial,
  punchingSystem = 'SPORTIDUINO',
  onDismiss,
  onSave,
  onSaved,
  guardsNavigation = true,
}: DistanceDialogProps) {
  // Формат дистанции: у новой — как у соревнования. От него зависят баллы КП и минимум КП.
  const competitionFormat = competitionCourseFormat(direction, byChoiceMode)
  const [formatOption, setFormatOption] = useState(distanceFormatOption(initial, competitionFormat))
  const format = distanceOptionFormat(formatOption)
  const isByChoice = format.direction === 'BY_CHOICE'
  const hasScores = ranksByScore(format.direction, format.byChoiceMode)
  const hasMinControls = isMinControls(format.direction, format.byChoiceMode)
  const [name, setName] = useState(initial?.name ?? '')
  const [lengthMeters, setLengthMeters] = useState(initial?.lengthMeters ? String(initial.lengthMeters) : '')
  const [climbMeters, setClimbMeters] = useState(initial?.climbMeters ? String(initial.climbMeters) : '')
  const [controlPointsInput, setControlPointsInput] = useState(
    initial ? formatControlPoints(initial.controlPoints, isByChoice, hasScores) : '',
  )
  const stationCodes = DEFAULT_STATION_CODES[punchingSystem]
  const [finishCp, setFinishCp] = useState((initial?.finishControlPoint ?? stationCodes?.finish)?.toString() ?? '')
  const [startCp, setStartCp] = useState((initial?.startControlPoint ?? stationCodes?.start)?.toString() ?? '')
  const [showStartCpError, setShowStartCpError] = useState(false)
  const [description, setDescription] = useState(initial?.description ?? '')
  const [minControls, setMinControls] = useState(initial?.minControlsCount ? String(initial.minControlsCount) : '')
  const [minControlsError, setMinControlsError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSave() {
    if (isStartCpRequired && !startCp) {
      setShowStartCpError(true)
      return null
    }
    const controlPoints = parseControlPoints(controlPointsInput, isByChoice, hasScores)
    // Пусто и 0 — «все КП».
    const minControlsCount = hasMinControls ? parseInt(minControls, 10) || null : null
    if (minControlsCount != null && minControlsCount > controlPoints.length) {
      setMinControlsError(`На дистанции всего ${controlPoints.length} КП — минимум не может быть больше`)
      return null
    }
    setSaving(true)
    setError(null)
    const problem = await onSave({
      key: initial?.key ?? crypto.randomUUID(),
      name: name.trim() || null,
      lengthMeters: parseInt(lengthMeters, 10) || 0,
      climbMeters: parseInt(climbMeters, 10) || 0,
      controlPoints,
      finishControlPoint: finishCp ? parseInt(finishCp, 10) : null,
      startControlPoint: isStartCpRequired && startCp ? parseInt(startCp, 10) : null,
      description: description.trim() || null,
      minControlsCount,
      ...distanceFormatFields(formatOption, competitionFormat),
    })
    setSaving(false)
    if (problem) {
      setError(problem)
      return null
    }
    return () => onSaved?.()
  }

  const hasChanges = useHasChanges([formatOption, name, lengthMeters, climbMeters, controlPointsInput, finishCp, startCp, description, minControls])

  return (
    <FormDialog
      title={initial ? 'Изменить дистанцию' : 'Новая дистанция'}
      hasChanges={hasChanges}
      onSave={handleSave}
      onClose={onDismiss}
      saving={saving}
      error={error}
      fieldError={minControlsError ?? (showStartCpError ? 'Укажите номер стартового КП' : null)}
      saveLabel={initial ? 'Сохранить' : 'Добавить'}
      guardsNavigation={guardsNavigation}
    >
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Название"
        className="rounded-md border border-outline bg-bg px-3 py-2 text-fg"
      />
      <div className="flex gap-2">
        <input
          value={lengthMeters}
          onChange={(e) => setLengthMeters(e.target.value.replace(/\D/g, ''))}
          placeholder="Длина (м)"
          inputMode="numeric"
          className="w-1/2 rounded-md border border-outline bg-bg px-3 py-2 text-fg"
        />
        <input
          value={climbMeters}
          onChange={(e) => setClimbMeters(e.target.value.replace(/\D/g, ''))}
          placeholder="Набор (м)"
          inputMode="numeric"
          className="w-1/2 rounded-md border border-outline bg-bg px-3 py-2 text-fg"
        />
      </div>
      <label className="flex flex-col gap-1">
        <LabeledSelect
          label="Формат дистанции"
          value={formatOption}
          options={distanceFormatOptions(formatOption)}
          onChange={setFormatOption}
        />
        <span className="text-xs text-on-surface-variant">
          {formatRanksByScore(format) !== formatRanksByScore(competitionFormat)
            ? `Места на этой дистанции — ${hasScores ? 'по баллам' : 'по времени'}, не как у формата соревнования. Политика КВ для таких дистанций задаётся в настройках соревнования`
            : 'Можно задать дистанции свой формат — например, «по выбору» для младших групп'}
        </span>
      </label>
      <input
        value={controlPointsInput}
        onChange={(e) => setControlPointsInput(e.target.value)}
        placeholder={hasScores ? '31:2 32:5 33:3 34' : hasMinControls ? '31* 32 33 34 (КП через пробел)' : '31 32 33 34 (КП через пробел)'}
        className="rounded-md border border-outline bg-bg px-3 py-2 text-fg"
      />
      {hasScores && (
        <p className="text-sm text-on-surface-variant">
          Формат «по выбору»: номер:баллы (например 32:5). Без баллов — по умолчанию 2. Звёздочка — обязательный КП (32:5*).
        </p>
      )}
      {hasMinControls && (
        <>
          <p className="text-sm text-on-surface-variant">Звёздочка после номера — обязательный КП (31*).</p>
          <div className="flex flex-col gap-1">
            <input
              value={minControls}
              onChange={(e) => {
                setMinControls(e.target.value.replace(/\D/g, ''))
                setMinControlsError(null)
              }}
              placeholder="Минимум КП"
              inputMode="numeric"
              className={`rounded-md border bg-bg px-3 py-2 text-fg ${minControlsError ? 'border-error' : 'border-outline'}`}
            />
            <p className={`text-sm ${minControlsError ? 'text-error' : 'text-on-surface-variant'}`}>
              {minControlsError ?? 'Сколько КП нужно взять. Пусто — все КП дистанции. Обязательные КП входят в это число'}
            </p>
          </div>
        </>
      )}
      <input
        value={finishCp}
        onChange={(e) => setFinishCp(e.target.value.replace(/\D/g, ''))}
        placeholder="Финишное КП"
        inputMode="numeric"
        className="rounded-md border border-outline bg-bg px-3 py-2 text-fg"
      />
      {isStartCpRequired && (
        <div className="flex flex-col gap-1">
          <input
            value={startCp}
            onChange={(e) => {
              setStartCp(e.target.value.replace(/\D/g, ''))
              setShowStartCpError(false)
            }}
            placeholder="Стартовое КП *"
            inputMode="numeric"
            className={`rounded-md border bg-bg px-3 py-2 text-fg ${showStartCpError ? 'border-error' : 'border-outline'}`}
          />
          <p className={`text-sm ${showStartCpError ? 'text-error' : 'text-on-surface-variant'}`}>
            {showStartCpError
              ? 'Укажите номер стартового КП — по нему определяется реальное время старта'
              : 'Номер КП на стартовой станции — по нему рассчитывается время старта'}
          </p>
        </div>
      )}
      <input
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Описание"
        className="rounded-md border border-outline bg-bg px-3 py-2 text-fg"
      />
    </FormDialog>
  )
}
