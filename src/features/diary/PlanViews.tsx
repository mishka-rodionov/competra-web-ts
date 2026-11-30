import type { PlannedSessionStatus } from '../../lib/diaryPlan'
import type { PlannedSession } from '../../types/plannedSession'
import type { Workout } from '../../types/workout'
import { PLAN_STATUS_LABELS, plannedTargetsText, plannedTitle, raceResultLine, workoutFactText } from './diaryFormat'
import { useRaceResults } from './hooks'
import { rpeLabel, sportColor, sportTypeLabel } from './labels'

/** Серый контур пропущенной плановой (как на Android). */
const MISSED_COLOR = '#9E9E9E'

/** Метка плановой: контур цвета вида спорта, пропущенная — серым контуром. */
export function PlannedMark({
  session,
  status,
  size = 10,
}: {
  session: PlannedSession
  status: PlannedSessionStatus
  size?: number
}) {
  const color = status === 'MISSED' ? MISSED_COLOR : sportColor(session.sportType)
  return (
    <span
      className="inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, border: `2px solid ${color}` }}
    />
  )
}

/**
 * Карточка плановой: тип и задание, цели, статус; выполненная — с фактом рядом с планом. «Записать» —
 * ручной ввод тренировки по плану (в вебе нет записи трека, поэтому «Начать» только на телефоне).
 */
export function PlannedSessionCard({
  session,
  status,
  linked,
  onOpen,
  onRecord,
}: {
  session: PlannedSession
  status: PlannedSessionStatus
  linked: Workout | undefined
  onOpen: () => void
  onRecord: () => void
}) {
  const { data: raceResults } = useRaceResults()
  const targets = plannedTargetsText(session)
  const fact = linked ? workoutFactText(linked) : ''
  // Результат старта: из тренировки-старта, иначе — из результатов соревнования (до синка тренировки).
  const result =
    (linked ? raceResultLine(linked) : null) ??
    (session.sourceCompetitionId ? (raceResults?.get(session.sourceCompetitionId)?.resultLine ?? null) : null)
  const line =
    targets && fact
      ? `План ${targets} → ${fact}`
      : targets
        ? `План: ${targets}`
        : fact
          ? `Сделано: ${fact}`
          : null
  const statusColor =
    status === 'DONE' ? 'text-primary' : status === 'MISSED' ? 'text-error' : 'text-on-surface-variant'
  return (
    <div className="flex items-center gap-3 rounded-lg border border-dashed border-outline bg-surface p-4">
      <PlannedMark session={session} status={status} size={12} />
      <button type="button" onClick={onOpen} className="flex flex-1 flex-col gap-1 text-left">
        <span className="text-base font-medium text-fg">{plannedTitle(session)}</span>
        <span className={`text-sm ${statusColor}`}>
          {sportTypeLabel(session.sportType)} · {PLAN_STATUS_LABELS[status]}
        </span>
        {line && <span className="text-sm text-on-surface-variant">{line}</span>}
        {result && <span className="text-sm text-on-surface-variant">{result}</span>}
        {!linked && !result && session.description?.trim() && (
          <span className="line-clamp-2 text-sm text-on-surface-variant">{session.description}</span>
        )}
      </button>
      {(status === 'TODAY' || status === 'MISSED') && (
        <button
          type="button"
          onClick={onRecord}
          className="rounded-md border border-outline px-3 py-1.5 text-sm text-fg"
        >
          Записать
        </button>
      )}
    </div>
  )
}

/** Шкала RPE 1–10; повторное нажатие снимает оценку. */
export function RpePicker({
  value,
  onChange,
}: {
  value: number | null
  onChange: (value: number | null) => void
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-1.5">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => onChange(value === v ? null : v)}
            className={`h-9 w-9 rounded-md border text-sm ${value === v ? 'border-primary bg-primary text-on-primary' : 'border-outline text-fg'}`}
          >
            {v}
          </button>
        ))}
      </div>
      <span className="text-sm text-on-surface-variant">
        {value != null
          ? `${value} — ${rpeLabel(value)}`
          : '1 — очень легко · 5 — тяжеловато · 7 — тяжело · 10 — максимум'}
      </span>
    </div>
  )
}

function Modal({
  title,
  children,
  onClose,
}: {
  title: string
  children: React.ReactNode
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-fg/40 p-4" onClick={onClose}>
      <div
        className="flex w-full max-w-sm flex-col gap-3 rounded-lg bg-surface p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-lg font-medium text-fg">{title}</h3>
        {children}
      </div>
    </div>
  )
}

/** «Это тренировка по плану «…»?» — одна плановая (Да / Нет) или список. */
export function PlanPromptDialog({
  candidates,
  onLink,
  onDismiss,
}: {
  candidates: PlannedSession[]
  onLink: (session: PlannedSession) => void
  onDismiss: () => void
}) {
  const single = candidates.length === 1 ? candidates[0] : null
  return (
    <Modal
      title={single ? `Это тренировка по плану «${plannedTitle(single)}»?` : 'Это тренировка по плану?'}
      onClose={onDismiss}
    >
      {single ? (
        <>
          {plannedTargetsText(single) && (
            <p className="text-sm text-on-surface-variant">План: {plannedTargetsText(single)}</p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onDismiss}
              className="flex-1 rounded-md border border-outline px-4 py-2 text-sm text-fg"
            >
              Нет
            </button>
            <button
              type="button"
              onClick={() => onLink(single)}
              className="flex-1 rounded-md bg-primary px-4 py-2 text-sm text-on-primary"
            >
              Да
            </button>
          </div>
        </>
      ) : (
        <>
          {candidates.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onLink(s)}
              className="rounded-md border border-outline px-3 py-2 text-left text-sm text-fg"
            >
              {[plannedTitle(s), plannedTargetsText(s)].filter(Boolean).join(' · ')}
            </button>
          ))}
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-md px-3 py-2 text-sm text-on-surface-variant"
          >
            Нет
          </button>
        </>
      )}
    </Modal>
  )
}

/** «Привязать к плану»: плановые дня тренировки ±1 день. */
export function LinkToPlanDialog({
  candidates,
  onLink,
  onDismiss,
}: {
  candidates: PlannedSession[]
  onLink: (session: PlannedSession) => void
  onDismiss: () => void
}) {
  return (
    <Modal title="Привязать к плану" onClose={onDismiss}>
      {candidates.length === 0 ? (
        <p className="text-sm text-on-surface-variant">
          На этот день, день до и после нет свободных плановых тренировок.
        </p>
      ) : (
        candidates.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onLink(s)}
            className="flex flex-col rounded-md border border-outline px-3 py-2 text-left"
          >
            <span className="text-sm font-medium text-fg">{plannedTitle(s)}</span>
            <span className="text-xs text-on-surface-variant">
              {[
                `${s.plannedDate.slice(8)}.${s.plannedDate.slice(5, 7)}`,
                sportTypeLabel(s.sportType),
                plannedTargetsText(s),
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </button>
        ))
      )}
      <button
        type="button"
        onClick={onDismiss}
        className="rounded-md px-3 py-2 text-sm text-on-surface-variant"
      >
        Отмена
      </button>
    </Modal>
  )
}
