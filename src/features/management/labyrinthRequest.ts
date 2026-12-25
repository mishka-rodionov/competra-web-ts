import type { LabyrinthFieldsValue } from './LabyrinthFields'

/** Поля запроса save/competitions из значений формы. */
export function labyrinthRequestFields(value: LabyrinthFieldsValue) {
  const penalty = parseInt(value.mispunchPenaltySeconds, 10)
  return {
    discipline: value.discipline,
    chipReuse: value.chipReuse,
    mispunchPolicy: value.mispunchPolicy,
    mispunchPenaltySeconds: value.mispunchPolicy === 'PENALTY' && !Number.isNaN(penalty) ? Math.min(penalty, 3600) : null,
  }
}
