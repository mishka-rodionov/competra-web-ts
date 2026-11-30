import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { diaryRepository } from '../api/diaryRepository'
import { useIsLoggedIn } from '../auth/useIsLoggedIn'
import { ErrorMessage } from '../components/ErrorMessage'
import { AuthFlow } from '../features/auth/AuthFlow'
import { plannedTitle } from '../features/diary/diaryFormat'
import { usePlannedSessions, useWorkouts } from '../features/diary/hooks'
import { SPORT_TYPE_OPTIONS, sportTypeLabel } from '../features/diary/labels'
import { RpePicker } from '../features/diary/PlanViews'
import { analytics } from '../lib/analytics/analytics'
import { AnalyticsEvents } from '../lib/analytics/events'
import { formatTime } from '../lib/dateUtils'
import { planPromptCandidates } from '../lib/diaryPlan'
import {
  MAX_IMPORT_FILE_BYTES,
  cadenceFor,
  findDuplicate,
  importErrorText,
  newWorkoutRequest,
  replaceRequest,
  sourceAppLabel,
} from '../lib/workoutImport'
import type { PlannedSession } from '../types/plannedSession'
import type { Workout } from '../types/workout'
import type { WorkoutDraft } from '../types/workoutImport'

type Decision = 'REPLACE' | 'NEW' | 'SKIP'

/** Тренировка из файла на экране проверки (мультиспорт — несколько). */
interface SessionState {
  draft: WorkoutDraft
  sportType: string | null
  rpe: number | null
  /** Ответ «Это тренировка по плану?»; null — «Нет». */
  plannedSessionId: number | null
  decision: Decision
}

const DECISION_LABELS: Record<Decision, string> = {
  REPLACE: 'Заменить трек и пульс из файла',
  NEW: 'Сохранить как новую',
  SKIP: 'Не сохранять',
}

function dateTimeText(ms: number): string {
  return new Date(ms).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function originText(w: Workout): string {
  switch (w.source) {
    case 'APP':
      return 'записана телефоном'
    case 'MANUAL':
      return 'введена вручную'
    case 'FILE':
      return 'импортирована из файла'
    case 'COMPETITION':
      return 'старт из результатов соревнования'
    default:
      return 'в дневнике'
  }
}

/** Что распознано в файле — по строке на величину (как на Android). */
function recognizedLines(draft: WorkoutDraft, sport: string | null): string[] {
  const lines: string[] = []
  const paused = draft.elapsedSeconds > draft.durationSeconds + 59
  lines.push(
    `Длительность ${formatTime(draft.durationSeconds)}${paused ? ` (всего ${formatTime(draft.elapsedSeconds)} с паузами)` : ''}`,
  )
  if (draft.distanceMeters != null) lines.push(`Дистанция ${(draft.distanceMeters / 1000).toFixed(2).replace('.', ',')} км`)
  if (draft.elevationGainMeters != null) lines.push(`Набор высоты ${draft.elevationGainMeters} м`)
  lines.push(draft.trackEncoded ? `GPS-трек: ${draft.trackPointsCount} точек` : 'Без GPS-трека')
  lines.push(
    draft.avgHeartRate != null
      ? `Пульс: средний ${draft.avgHeartRate}, максимальный ${draft.maxHeartRate} уд/мин`
      : 'Без пульса',
  )
  if (sport) {
    const cadence = cadenceFor(draft, sport)
    if (cadence != null) lines.push(`Каденс ${cadence} ${sport === 'CYCLING' ? 'об/мин' : 'шаг/мин'}`)
    if (sport === 'CYCLING' && draft.avgPowerWatts != null) lines.push(`Мощность ${draft.avgPowerWatts} Вт`)
  }
  if (draft.laps.length > 0) lines.push(`Круги: ${draft.laps.length}`)
  if (draft.isThinned) lines.push('Точек очень много — сохранено не больше одной в секунду')
  return lines
}

/**
 * «Импорт из файла» (этап 4а, `/diary/import`): файл FIT / GPX / TCX → `POST /diary/import` (сервер разбирает и
 * возвращает черновики, ничего не сохраняя) → экран проверки, как на Android: что распознано, вид спорта, «Это
 * тренировка по плану?», RPE, дубль — «Заменить трек и пульс из файла / Сохранить как новую / Отмена» → обычный
 * `POST /diary/workouts`.
 */
export function DiaryImportPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isLoggedIn = useIsLoggedIn()
  const { data: workouts } = useWorkouts()
  const { data: plannedSessions } = usePlannedSessions()

  const [loading, setLoading] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [format, setFormat] = useState<string | null>(null)
  const [sessions, setSessions] = useState<SessionState[]>([])
  const [saving, setSaving] = useState(false)

  if (!isLoggedIn) return <AuthFlow onLoginSuccess={() => {}} />

  const existing = workouts ?? []
  const duplicateOf = (s: SessionState): Workout | null =>
    s.sportType ? findDuplicate(s.draft, s.sportType, existing) : null
  const candidatesOf = (s: SessionState): PlannedSession[] =>
    s.sportType
      ? planPromptCandidates(
          {
            id: -1,
            sportType: s.sportType,
            status: 'COMPLETED',
            scheduledDate: null,
            startedAt: s.draft.startedAt,
            durationSeconds: s.draft.durationSeconds,
            distanceMeters: null,
            elevationGainMeters: null,
            plannedSessionId: null,
          },
          plannedSessions ?? [],
          existing,
        )
      : []
  const willSave = (s: SessionState): boolean =>
    s.sportType != null && (duplicateOf(s) == null || s.decision !== 'SKIP')

  function update(index: number, patch: Partial<SessionState>) {
    setSessions((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)))
  }

  async function handleFile(file: File) {
    setFileName(file.name)
    setError(null)
    setSessions([])
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setError(importErrorText('FILE_TOO_LARGE'))
      return
    }
    setLoading(true)
    const result = await diaryRepository.importFile(file)
    setLoading(false)
    if (result.kind === 'error') {
      setError(importErrorText(result.message))
      return
    }
    setFormat(result.data.format)
    setSessions(
      result.data.workouts.map((draft) => ({
        draft,
        sportType: draft.sportType ?? null,
        rpe: null,
        plannedSessionId: null,
        decision: 'REPLACE',
      })),
    )
  }

  async function save(override?: Decision) {
    if (!format || saving) return
    setSaving(true)
    setError(null)
    const savedIds: number[] = []
    for (const raw of sessions) {
      const s = override ? { ...raw, decision: override } : raw
      if (!willSave(s) || !s.sportType) continue
      const duplicate = duplicateOf(s)
      const plan = candidatesOf(s).find((p) => p.id === s.plannedSessionId) ?? null
      const replace = duplicate != null && s.decision === 'REPLACE'
      const request = replace
        ? replaceRequest(s.draft, duplicate, s.rpe, plan?.id ?? null, plan?.workoutType ?? null)
        : newWorkoutRequest(s.draft, s.sportType, s.rpe, plan?.id ?? null, plan?.workoutType ?? null)
      const result = await diaryRepository.saveWorkout(request)
      if (result.kind === 'error') {
        setError(result.message)
        continue
      }
      const saved = result.data[0]
      if (saved) savedIds.push(saved.id)
      const linkedPlan = plan != null && (!replace || duplicate?.plannedSessionId == null)
      const rpeSet = s.rpe != null && (!replace || duplicate?.rpe == null)
      if (linkedPlan) analytics.trackEvent(AnalyticsEvents.diaryWorkoutLinkedToPlan('import'))
      if (rpeSet && s.rpe != null) analytics.trackEvent(AnalyticsEvents.diaryWorkoutRpeSet(s.rpe, 'import'))
      analytics.trackEvent(
        AnalyticsEvents.diaryWorkoutImported(format, s.draft.sourceApp, replace, s.draft.heartRateEncoded != null),
      )
    }
    await queryClient.invalidateQueries({ queryKey: ['workouts'] })
    setSaving(false)
    if (savedIds.length === 1) navigate(`/diary/${savedIds[0]}`, { replace: true })
    else if (savedIds.length > 1) navigate('/diary', { replace: true })
  }

  const single = sessions.length === 1 ? sessions[0] : null
  const singleDuplicate = single ? duplicateOf(single) : null
  // Мультиспорт: тренировка без выбранного вида спорта (плавание и т. п.) просто не сохраняется.
  const canSave = !saving && sessions.some(willSave)

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <header className="flex items-center gap-2 border-b border-outline-variant px-2 py-3">
        <button type="button" onClick={() => navigate(-1)} aria-label="Назад" className="px-2 text-xl">
          ←
        </button>
        <div className="flex flex-col">
          <h1 className="text-lg font-medium">Импорт тренировки</h1>
          {fileName && <span className="text-xs text-on-surface-variant">{fileName}</span>}
        </div>
      </header>

      <div className="flex flex-col gap-4 p-4">
        {sessions.length === 0 && (
          <>
            <p className="text-sm text-on-surface-variant">
              Файл FIT, GPX или TCX с часов: Garmin Connect, Polar Flow, Suunto, Coros, Strava («Экспорт исходного
              файла»). Файл разбирается на сервере и сохраняется только после проверки.
            </p>
            <label className="cursor-pointer self-start rounded-md bg-primary px-4 py-2 text-sm font-medium text-on-primary">
              {loading ? 'Читаю файл…' : error ? 'Выбрать другой файл' : 'Выбрать файл'}
              <input
                type="file"
                accept=".fit,.gpx,.tcx,.FIT,.GPX,.TCX"
                className="hidden"
                disabled={loading}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void handleFile(file)
                }}
              />
            </label>
          </>
        )}

        {error && <ErrorMessage message={error} />}

        {sessions.length > 1 && (
          <p className="text-sm text-on-surface-variant">
            В файле {sessions.length} тренировки — каждая сохранится отдельно (переходы мультиспорта пропущены).
          </p>
        )}

        {sessions.map((s, index) => {
          const duplicate = duplicateOf(s)
          const candidates = candidatesOf(s)
          const replace = duplicate != null && s.decision === 'REPLACE'
          const keepsPlan = replace && duplicate?.plannedSessionId != null
          const keptRpe = replace ? (duplicate?.rpe ?? null) : null
          const app = sourceAppLabel(s.draft.sourceApp)
          return (
            <div key={index} className="flex flex-col gap-3 rounded-lg border border-outline-variant bg-surface p-4">
              <div>
                <h2 className="text-base font-medium">{dateTimeText(s.draft.startedAt)}</h2>
                <p className="text-xs text-on-surface-variant">{[s.draft.format, app].filter(Boolean).join(' · ')}</p>
              </div>
              <ul className="flex flex-col gap-0.5 text-sm">
                {recognizedLines(s.draft, s.sportType).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>

              <div className="flex flex-col gap-1">
                <h3 className="text-sm font-medium">Вид спорта</h3>
                {s.draft.sportType == null && (
                  <p className="text-xs text-error">
                    В файле: {s.draft.sportName ?? 'не указан'} — выберите вид спорта
                    {sessions.length > 1 ? ', иначе эта тренировка не сохранится' : ''}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {SPORT_TYPE_OPTIONS.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => update(index, { sportType: key, plannedSessionId: null })}
                      className={`rounded-full border px-3 py-1 text-sm ${
                        s.sportType === key ? 'border-primary bg-primary text-on-primary' : 'border-outline text-fg'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {duplicate && (
                <div className="flex flex-col gap-1 rounded-md border border-outline-variant p-3">
                  <h3 className="text-sm font-medium">Такая тренировка уже есть ({originText(duplicate)})</h3>
                  <p className="text-xs text-on-surface-variant">
                    {[
                      sportTypeLabel(duplicate.sportType),
                      duplicate.startedAt != null ? dateTimeText(duplicate.startedAt) : null,
                      duplicate.durationSeconds != null ? formatTime(duplicate.durationSeconds) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="text-xs text-on-surface-variant">
                    {duplicate.source === 'COMPETITION'
                      ? 'Замена возьмёт из файла трек, пульс, каденс и круги. Время и дистанция остаются из результатов, RPE, заметка и план — как были.'
                      : 'Замена возьмёт из файла трек, пульс, каденс, круги, длительность и дистанцию. RPE, заметка и план останутся.'}
                  </p>
                  {sessions.length > 1 &&
                    (Object.keys(DECISION_LABELS) as Decision[]).map((decision) => (
                      <label key={decision} className="flex items-center gap-2 text-sm">
                        <input
                          type="radio"
                          name={`decision-${index}`}
                          checked={s.decision === decision}
                          onChange={() => update(index, { decision })}
                        />
                        {DECISION_LABELS[decision]}
                      </label>
                    ))}
                </div>
              )}

              {s.sportType && !(duplicate && s.decision === 'SKIP') && (
                <>
                  {candidates.length > 0 && !keepsPlan && (
                    <div className="flex flex-col gap-1">
                      <h3 className="text-sm font-medium">Это тренировка по плану?</h3>
                      {candidates.map((plan) => (
                        <label key={plan.id} className="flex items-center gap-2 text-sm">
                          <input
                            type="radio"
                            name={`plan-${index}`}
                            checked={s.plannedSessionId === plan.id}
                            onChange={() => update(index, { plannedSessionId: plan.id })}
                          />
                          {plannedTitle(plan)}
                        </label>
                      ))}
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="radio"
                          name={`plan-${index}`}
                          checked={s.plannedSessionId == null}
                          onChange={() => update(index, { plannedSessionId: null })}
                        />
                        Нет
                      </label>
                    </div>
                  )}
                  <div className="flex flex-col gap-1">
                    <h3 className="text-sm font-medium">Как тяжело было? (RPE)</h3>
                    {keptRpe != null ? (
                      <p className="text-sm">Останется {keptRpe} — оценка уже поставлена</p>
                    ) : (
                      <RpePicker value={s.rpe} onChange={(rpe) => update(index, { rpe })} />
                    )}
                  </div>
                </>
              )}
            </div>
          )
        })}

        {sessions.length > 0 && (
          <div className="flex flex-col gap-2">
            {single && singleDuplicate ? (
              <>
                <button
                  type="button"
                  disabled={saving || single.sportType == null}
                  onClick={() => void save('REPLACE')}
                  className="rounded-md bg-primary px-4 py-3 text-sm font-medium text-on-primary disabled:opacity-50"
                >
                  Заменить трек и пульс из файла
                </button>
                <button
                  type="button"
                  disabled={saving || single.sportType == null}
                  onClick={() => void save('NEW')}
                  className="rounded-md border border-outline px-4 py-3 text-sm font-medium text-fg disabled:opacity-50"
                >
                  Сохранить как новую
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!canSave}
                onClick={() => void save()}
                className="rounded-md bg-primary px-4 py-3 text-sm font-medium text-on-primary disabled:opacity-50"
              >
                {saving ? 'Сохранение…' : sessions.length > 1 ? `Сохранить (${sessions.filter(willSave).length})` : 'Сохранить'}
              </button>
            )}
            <button type="button" onClick={() => navigate(-1)} className="px-4 py-2 text-sm text-primary">
              Отмена
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
