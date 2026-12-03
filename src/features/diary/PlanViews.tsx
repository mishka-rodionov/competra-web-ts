import type { PlannedSessionStatus } from '../../lib/diaryPlan'
import type { PlannedSession } from '../../types/plannedSession'
import type { Workout } from '../../types/workout'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { plannedSessionRepository } from '../../api/plannedSessionRepository'
import { analytics } from '../../lib/analytics/analytics'
import { AnalyticsEvents } from '../../lib/analytics/events'
import {
  SKIP_REASON_LABELS,
  plannedStatusText,
  plannedTargetsText,
  plannedTitle,
  raceResultLine,
  workoutFactText,
} from './diaryFormat'
import { useRaceResults } from './hooks'
import { today } from '../../lib/diaryStats'
import { rpeLabel, sportColor, sportTypeLabel } from './labels'
import { complianceOf } from '../../lib/planCompliance'
import { complianceColor, complianceFill } from './complianceFormat'

/**
 * Метка плановой: контур цвета вида спорта; пропущенная без причины — красным контуром, с причиной — серым (этап 4д,
 * как на Android). Старт RACE не окрашивается: пропущенный — серым, как раньше.
 */
export function PlannedMark({
  session,
  status,
  size = 10,
}: {
  session: PlannedSession
  status: PlannedSessionStatus
  size?: number
}) {
  const color =
    status === 'SKIPPED' || (status === 'MISSED' && session.workoutType === 'RACE')
      ? complianceColor('SKIPPED')
      : status === 'MISSED'
        ? complianceColor('MISSED')
        : sportColor(session.sportType)
  return (
    <span
      className="inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, border: `2px solid ${color}` }}
    />
  )
}

/**
 * Карточка плановой: тип и задание, цели, статус; выполненная — с фактом рядом с планом. «Записать» —
 * ручной ввод тренировки по плану (в вебе нет записи трека, поэтому «Начать» только на телефоне). Выполненная с долей
 * (этап 4д) — полоса слева цветом шкалы и «98 %» в строке статуса.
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
  const queryClient = useQueryClient()
  const [skipping, setSkipping] = useState(false)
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
  const compliance = complianceOf(session, linked, today())
  const stripe = complianceFill(compliance)
  return (
    <div
      className="flex items-center gap-3 rounded-lg border border-dashed border-outline bg-surface p-4"
      style={stripe ? { borderLeft: `4px solid ${stripe}` } : undefined}
    >
      <PlannedMark session={session} status={status} size={12} />
      <button type="button" onClick={onOpen} className="flex flex-1 flex-col gap-1 text-left">
        <span className="text-base font-medium text-fg">{plannedTitle(session)}</span>
        <span className={`text-sm ${statusColor}`}>
          {sportTypeLabel(session.sportType)} · {plannedStatusText(session, status, today())}
          {stripe && compliance?.percent != null && (
            <>
              {' · '}
              <span className="font-medium" style={{ color: stripe }}>
                {compliance.percent} %
              </span>
            </>
          )}
        </span>
        {line && <span className="text-sm text-on-surface-variant">{line}</span>}
        {result && <span className="text-sm text-on-surface-variant">{result}</span>}
        {status === 'SKIPPED' && session.skipNote && (
          <span className="text-sm text-on-surface-variant">{session.skipNote}</span>
        )}
        {!linked && !result && session.description?.trim() && (
          <span className="line-clamp-2 text-sm text-on-surface-variant">{session.description}</span>
        )}
      </button>
      <div className="flex flex-col items-end gap-1">
        {(status === 'TODAY' || status === 'MISSED') && (
          <button
            type="button"
            onClick={onRecord}
            className="rounded-md border border-outline px-3 py-1.5 text-sm text-fg"
          >
            Записать
          </button>
        )}
        {status === 'SKIPPED' ? (
          <button type="button" className="text-sm text-primary" onClick={() => saveSkip(null, null)}>
            Отменить пропуск
          </button>
        ) : (
          status !== 'DONE' &&
          !session.sourceCompetitionId && (
            <button type="button" className="text-sm text-primary" onClick={() => setSkipping(true)}>
              Пропущу…
            </button>
          )
        )}
      </div>
      {skipping && (
        <SkipDialog
          session={session}
          onConfirm={(reason, note) => {
            setSkipping(false)
            void saveSkip(reason, note)
          }}
          onClose={() => setSkipping(false)}
        />
      )}
    </div>
  )

  /** «Пропущу…» / «Отменить пропуск»: upsert плановой с причиной (этап 3г). */
  async function saveSkip(reason: string | null, note: string | null) {
    const result = await plannedSessionRepository.save({
      plannedSessionId: session.id,
      plannedDate: session.plannedDate,
      sportType: session.sportType,
      workoutType: session.workoutType,
      trainingKind: session.trainingKind,
      title: session.title,
      description: session.description,
      targetDurationSeconds: session.targetDurationSeconds,
      targetDistanceMeters: session.targetDistanceMeters,
      targetIntensityType: session.targetIntensityType,
      targetIntensityValue: session.targetIntensityValue,
      trainingCourseId: session.trainingCourseId,
      sortOrder: session.sortOrder,
      racePriority: session.racePriority ?? null,
      skipReason: reason,
      skipNote: note,
    })
    if (result.kind === 'success') {
      if (reason) analytics.trackEvent(AnalyticsEvents.diaryPlannedSessionSkipped(reason))
      await queryClient.invalidateQueries({ queryKey: ['planned-sessions'] })
    }
  }
}

/** «Пропущу…»: причина и необязательная заметка. */
function SkipDialog({
  session,
  onConfirm,
  onClose,
}: {
  session: PlannedSession
  onConfirm: (reason: string, note: string | null) => void
  onClose: () => void
}) {
  const [reason, setReason] = useState(session.skipReason ?? 'ILLNESS')
  const [note, setNote] = useState(session.skipNote ?? '')
  return (
    <Modal title={`Пропущу «${plannedTitle(session)}»`} onClose={onClose}>
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(SKIP_REASON_LABELS).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setReason(value)}
            className={`rounded-full border px-3 py-1 text-sm ${reason === value ? 'border-primary bg-primary text-on-primary' : 'border-outline text-fg'}`}
          >
            {label[0].toUpperCase() + label.slice(1)}
          </button>
        ))}
      </div>
      <textarea
        value={note}
        maxLength={500}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Заметка (необязательно)"
        className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
      />
      <div className="flex gap-2">
        <button type="button" onClick={onClose} className="flex-1 rounded-md border border-outline px-4 py-2 text-sm text-fg">
          Отмена
        </button>
        <button
          type="button"
          onClick={() => onConfirm(reason, note.trim() || null)}
          className="flex-1 rounded-md bg-primary px-4 py-2 text-sm text-on-primary"
        >
          Пропущу
        </button>
      </div>
    </Modal>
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
