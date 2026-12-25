import { LabeledSelect } from '../../components/LabeledSelect'
import { DISCIPLINE_OPTIONS, MISPUNCH_POLICY_OPTIONS } from './dictionaries'

/** Поля дисциплины, переиспользования чипов и ошибки отметки — в форме создания и на вкладке «Общее». */
export interface LabyrinthFieldsValue {
  discipline: string
  chipReuse: boolean
  mispunchPolicy: string
  /** Штраф за ошибку, секунд, строкой из поля ввода. */
  mispunchPenaltySeconds: string
}

interface LabyrinthFieldsProps {
  value: LabyrinthFieldsValue
  /** Смена дисциплины — с пресетом «Лабиринт» (см. disciplinePatch). */
  onDiscipline: (discipline: string) => void
  onChange: (patch: Partial<LabyrinthFieldsValue>) => void
  /** Дисциплину уже нельзя сменить (например, у соревнования есть заходы с результатами). */
  disciplineLocked?: boolean
}

/**
 * Дисциплина «Классика / Спортивный лабиринт», «Переиспользовать чипы» и политика ошибки отметки
 * (пропуск или КП не по порядку на дистанции в заданном направлении). Аналог Android —
 * `CommonCompetitionFieldScreen` (DisciplineSelector, ChipReuseSwitch, MispunchPolicySelector).
 */
export function LabyrinthFields({ value, onDiscipline, onChange, disciplineLocked = false }: LabyrinthFieldsProps) {
  return (
    <>
      {disciplineLocked ? (
        <span className="text-sm text-on-surface-variant">
          Дисциплина: {DISCIPLINE_OPTIONS.find(([k]) => k === value.discipline)?.[1] ?? 'Классика'}
        </span>
      ) : (
        <LabeledSelect label="Дисциплина" value={value.discipline} options={DISCIPLINE_OPTIONS} onChange={onDiscipline} />
      )}
      <span className="-mt-2 text-xs text-on-surface-variant">
        {value.discipline === 'LABYRINTH'
          ? 'Несколько заходов, итог — сумма времени. Включены старт по станции, переиспользование чипов и штраф за ошибку. Дистанции групп по заходам — на вкладке «Заходы»'
          : 'Один старт на участника, дистанция задаётся у группы'}
      </span>
      <label className="flex items-center justify-between gap-2">
        <span className="flex flex-col">
          <span className="text-base text-fg">Переиспользовать чипы</span>
          <span className="text-sm text-on-surface-variant">
            Чип выдаётся на старте в приложении и возвращается после считывания — хватит небольшого набора чипов
          </span>
        </span>
        <input type="checkbox" checked={value.chipReuse} onChange={(e) => onChange({ chipReuse: e.target.checked })} />
      </label>
      <LabeledSelect
        label="Ошибка отметки"
        value={value.mispunchPolicy}
        options={MISPUNCH_POLICY_OPTIONS}
        onChange={(mispunchPolicy) =>
          onChange({
            mispunchPolicy,
            ...(mispunchPolicy === 'PENALTY' && !value.mispunchPenaltySeconds ? { mispunchPenaltySeconds: '30' } : {}),
          })
        }
      />
      {value.mispunchPolicy === 'PENALTY' ? (
        <>
          <label className="flex flex-col gap-1">
            <span className="text-sm text-on-surface-variant">Штраф за ошибку, секунд</span>
            <input
              type="number"
              min={0}
              max={3600}
              value={value.mispunchPenaltySeconds}
              onChange={(e) => onChange({ mispunchPenaltySeconds: e.target.value.replace(/\D/g, '').slice(0, 4) })}
              className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
            />
          </label>
          <span className="-mt-2 text-xs text-on-surface-variant">
            Ошибка — пропущенный КП или КП не по порядку. Лишние и повторные отметки не штрафуются
          </span>
        </>
      ) : (
        <span className="-mt-2 text-xs text-on-surface-variant">Пропущенный КП или КП не по порядку снимает участника</span>
      )}
    </>
  )
}

