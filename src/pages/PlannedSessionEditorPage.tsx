import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { plannedSessionRepository } from '../api/plannedSessionRepository'
import { useIsLoggedIn } from '../auth/useIsLoggedIn'
import { BackButton } from '../components/BackButton'
import { ErrorMessage } from '../components/ErrorMessage'
import { LabeledSelect } from '../components/LabeledSelect'
import { Loading } from '../components/Loading'
import { TextInput } from '../components/TextInput'
import { UnsavedChangesDialog } from '../components/UnsavedChangesDialog'
import { AuthFlow } from '../features/auth/AuthFlow'
import { usePlannedSessions, useTrainingCourses } from '../features/diary/hooks'
import { SPORT_TYPE_OPTIONS, WORKOUT_TYPE_OPTIONS, hasDistance, rpeLabel } from '../features/diary/labels'
import { analytics } from '../lib/analytics/analytics'
import { AnalyticsEvents } from '../lib/analytics/events'
import { today } from '../lib/diaryStats'
import { useLeaveGuard } from '../lib/useLeaveGuard'
import type { PlannedSession } from '../types/plannedSession'

type IntensityKind = 'NONE' | 'HEART_RATE_ZONE' | 'RPE'

interface FormState {
  plannedDate: string
  sportType: string
  workoutType: string
  isAzimuth: boolean
  trainingCourseId: number | null
  title: string
  description: string
  durationMinutes: string
  distanceKm: string
  intensityKind: IntensityKind
  intensityValue: number | null
  /** Приоритет старта A / B / C — у типа «Старт» (этап 3в). */
  racePriority: string
}

const RACE_PRIORITIES: [string, string, string][] = [
  ['A', 'A — главный', 'Главный старт сезона: к нему считается прогноз свежести'],
  ['B', 'B — важный', 'Важный старт'],
  ['C', 'C — тренировочный', 'Тренировочный старт'],
]

function formFromSession(s: PlannedSession): FormState {
  return {
    plannedDate: s.plannedDate,
    sportType: s.sportType,
    workoutType: s.workoutType,
    isAzimuth: s.trainingKind === 'AZIMUTH',
    trainingCourseId: s.trainingCourseId,
    title: s.title ?? '',
    description: s.description ?? '',
    durationMinutes: s.targetDurationSeconds != null ? String(Math.round(s.targetDurationSeconds / 60)) : '',
    distanceKm: s.targetDistanceMeters != null ? String(s.targetDistanceMeters / 1000) : '',
    intensityKind:
      s.targetIntensityType === 'HEART_RATE_ZONE' || s.targetIntensityType === 'RPE'
        ? s.targetIntensityType
        : 'NONE',
    intensityValue: s.targetIntensityValue,
    racePriority: s.racePriority ?? 'B',
  }
}

/**
 * Редактор плановой тренировки (`/diary/plan/create?date=YYYY-MM-DD`, `/diary/plan/:id/edit`): день, вид
 * спорта, тип, задание, цели и интенсивность. Тот же набор полей, что на Android.
 */
export function PlannedSessionEditorPage() {
  const { id } = useParams<{ id: string }>()
  const sessionId = id != null ? Number(id) : null
  const [searchParams] = useSearchParams()
  const fromCalendar = searchParams.get('from') === 'calendar'
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isLoggedIn = useIsLoggedIn()
  const { data: sessions, isLoading } = usePlannedSessions()
  const { data: courses } = useTrainingCourses()
  const existing = sessionId != null ? sessions?.find((s) => s.id === sessionId) : undefined

  const [form, setForm] = useState<FormState>(() => {
    const date = searchParams.get('date')
    return {
      plannedDate: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today(),
      sportType: 'RUNNING',
      workoutType: 'EASY',
      isAzimuth: false,
      trainingCourseId: null,
      title: '',
      description: '',
      durationMinutes: '',
      distanceKm: '',
      intensityKind: 'NONE',
      intensityValue: null,
      racePriority: 'B',
    }
  })
  // С чем сравнивать правки: форма при открытии. Подставленный день правкой не считается.
  const [savedForm, setSavedForm] = useState(form)
  const guard = useLeaveGuard(isLoggedIn && JSON.stringify(form) !== JSON.stringify(savedForm))
  const [loadedId, setLoadedId] = useState<number | null>(null)
  if (existing && existing.id !== loadedId) {
    setLoadedId(existing.id)
    setForm(formFromSession(existing))
    setSavedForm(formFromSession(existing))
  }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  if (!isLoggedIn) return <AuthFlow onLoginSuccess={() => {}} />
  if (sessionId != null && isLoading) return <Loading />

  function patch(p: Partial<FormState>) {
    setForm((prev) => ({ ...prev, ...p }))
  }

  /** true — сохранено. Куда уйти дальше, решает вызывающий. */
  async function save(): Promise<boolean> {
    const minutes = form.durationMinutes.trim() ? Number(form.durationMinutes) : null
    const km = form.distanceKm.trim() ? Number(form.distanceKm.replace(',', '.')) : null
    if (
      (minutes != null && !(Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440)) ||
      (km != null && !(km > 0 && km <= 1000))
    ) {
      setError('Проверьте длительность (1–1440 мин) и дистанцию (до 1000 км)')
      return false
    }
    const isAzimuth = form.isAzimuth && form.sportType === 'ORIENTEERING'
    const intensity = form.intensityKind !== 'NONE' && form.intensityValue != null
    setError(null)
    setSaving(true)
    const result = await plannedSessionRepository.save({
      plannedSessionId: sessionId,
      plannedDate: form.plannedDate,
      sportType: form.sportType,
      workoutType: form.workoutType,
      trainingKind: isAzimuth ? 'AZIMUTH' : 'REGULAR',
      title: form.title.trim() || null,
      description: form.description.trim() || null,
      targetDurationSeconds: minutes != null ? minutes * 60 : null,
      targetDistanceMeters: km != null && hasDistance(form.sportType) ? Math.round(km * 1000) : null,
      targetIntensityType: intensity ? form.intensityKind : null,
      targetIntensityValue: intensity ? form.intensityValue : null,
      trainingCourseId: isAzimuth ? form.trainingCourseId : null,
      sortOrder: existing?.sortOrder ?? 0,
      racePriority: form.workoutType === 'RACE' ? form.racePriority : null,
      // Пропуск ставится на карточке — редактор его сохраняет как есть.
      skipReason: existing?.skipReason ?? null,
      skipNote: existing?.skipNote ?? null,
    })
    if (result.kind === 'success') {
      analytics.trackEvent(
        AnalyticsEvents.diaryPlannedSessionSaved(
          form.sportType,
          form.workoutType,
          sessionId == null,
          intensity,
          fromCalendar ? 'calendar_day' : 'editor',
        ),
      )
      await queryClient.invalidateQueries({ queryKey: ['planned-sessions'] })
      return true
    }
    setError(result.message)
    setSaving(false)
    return false
  }

  async function handleSave() {
    if (!(await save())) return
    guard.allowLeave()
    navigate('/diary')
  }

  async function handleSaveAndLeave() {
    const saved = await save()
    if (saved) guard.leave()
    return saved
  }

  async function handleDelete() {
    if (sessionId == null) return
    const result = await plannedSessionRepository.delete(sessionId)
    if (result.kind === 'success') {
      await queryClient.invalidateQueries({ queryKey: ['planned-sessions'] })
      await queryClient.invalidateQueries({ queryKey: ['workouts'] })
      guard.allowLeave()
      navigate('/diary')
    } else {
      setError('Не удалось удалить плановую тренировку')
      setConfirmDelete(false)
    }
  }

  // Старт из Competra: день, вид спорта и тип — от соревнования (сервер их и не примет).
  const fromCompetition = existing?.sourceCompetitionId != null

  const range: number[] | null =
    form.intensityKind === 'HEART_RATE_ZONE'
      ? [1, 2, 3, 4, 5]
      : form.intensityKind === 'RPE'
        ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
        : null

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <header className="flex items-center gap-1 border-b border-outline-variant px-1 py-1">
        <BackButton onClick={() => navigate(-1)} />
        <h1 className="text-lg font-medium">
          {sessionId == null ? 'Запланировать тренировку' : 'Плановая тренировка'}
        </h1>
      </header>

      <div className="flex flex-col gap-4 p-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm text-on-surface-variant">День</span>
          <input
            type="date"
            value={form.plannedDate}
            disabled={fromCompetition}
            onChange={(e) => e.target.value && patch({ plannedDate: e.target.value })}
            className="rounded-md border border-outline bg-surface px-3 py-2 text-fg disabled:opacity-60"
          />
        </label>
        {fromCompetition && (
          <p className="text-sm text-on-surface-variant">
            Старт из Competra: день, вид спорта и тип берутся из соревнования
          </p>
        )}

        {!fromCompetition && <LabeledSelect
          label="Вид спорта"
          value={form.sportType}
          options={SPORT_TYPE_OPTIONS}
          onChange={(sportType) =>
            patch({
              sportType,
              isAzimuth: form.isAzimuth && sportType === 'ORIENTEERING',
              workoutType: sportType === 'STRENGTH' ? 'STRENGTH' : form.workoutType,
              distanceKm: hasDistance(sportType) ? form.distanceKm : '',
            })
          }
        />}

        {form.sportType === 'ORIENTEERING' && !fromCompetition && (
          <label className="flex items-center gap-2 text-sm text-fg">
            <input
              type="checkbox"
              checked={form.isAzimuth}
              onChange={(e) =>
                patch({
                  isAzimuth: e.target.checked,
                  workoutType: e.target.checked ? 'TECHNIQUE' : form.workoutType,
                })
              }
            />
            Тренировка азимута (начинается на телефоне)
          </label>
        )}
        {form.isAzimuth && (
          <LabeledSelect
            label="Тренировочная дистанция"
            value={form.trainingCourseId ?? 0}
            options={[
              [0, 'Выбрать при старте'] as [number, string],
              ...(courses ?? []).map((c) => [c.id, c.name] as [number, string]),
            ]}
            onChange={(v) => patch({ trainingCourseId: v === 0 ? null : v })}
          />
        )}
        {!form.isAzimuth && !fromCompetition && (
          <LabeledSelect
            label="Тип тренировки"
            value={form.workoutType}
            options={WORKOUT_TYPE_OPTIONS}
            onChange={(workoutType) => patch({ workoutType })}
          />
        )}

        {form.workoutType === 'RACE' && (
          <div className="flex flex-col gap-2">
            <span className="text-sm text-on-surface-variant">Приоритет старта</span>
            <div className="flex flex-wrap gap-2">
              {RACE_PRIORITIES.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => patch({ racePriority: value })}
                  className={`rounded-full border px-3 py-1.5 text-sm ${form.racePriority === value ? 'border-primary bg-primary text-on-primary' : 'border-outline text-fg'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-sm text-on-surface-variant">
              {RACE_PRIORITIES.find(([v]) => v === form.racePriority)?.[2]}
            </span>
          </div>
        )}

        <TextInput
          label="Коротко, например «3×10′ Z4»"
          value={form.title}
          onChange={(title) => patch({ title })}
        />
        <TextInput
          label="Задание"
          multiline
          value={form.description}
          onChange={(description) => patch({ description })}
        />

        <div className="flex gap-2">
          <div className="flex-1">
            <TextInput
              label="Длительность, мин"
              value={form.durationMinutes}
              onChange={(v) => patch({ durationMinutes: v.replace(/\D/g, '') })}
            />
          </div>
          {hasDistance(form.sportType) && (
            <div className="flex-1">
              <TextInput
                label="Дистанция, км"
                value={form.distanceKm}
                onChange={(v) => patch({ distanceKm: v.replace(/[^\d.,]/g, '') })}
              />
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm text-on-surface-variant">Интенсивность</span>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['NONE', 'Не задана'],
                ['HEART_RATE_ZONE', 'Зона пульса'],
                ['RPE', 'RPE'],
              ] as [IntensityKind, string][]
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                onClick={() =>
                  patch({
                    intensityKind: kind,
                    intensityValue:
                      kind === 'NONE'
                        ? null
                        : kind === 'HEART_RATE_ZONE'
                          ? form.intensityValue != null && form.intensityValue <= 5
                            ? form.intensityValue
                            : 2
                          : (form.intensityValue ?? 5),
                  })
                }
                className={`rounded-full border px-3 py-1.5 text-sm ${form.intensityKind === kind ? 'border-primary bg-primary text-on-primary' : 'border-outline text-fg'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {range && (
            <div className="flex flex-wrap gap-1.5">
              {range.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => patch({ intensityValue: v })}
                  className={`h-9 min-w-9 rounded-md border px-2 text-sm ${form.intensityValue === v ? 'border-primary bg-primary text-on-primary' : 'border-outline text-fg'}`}
                >
                  {form.intensityKind === 'HEART_RATE_ZONE' ? `Z${v}` : v}
                </button>
              ))}
            </div>
          )}
          {form.intensityKind === 'RPE' && form.intensityValue != null && (
            <span className="text-sm text-on-surface-variant">
              {form.intensityValue} — {rpeLabel(form.intensityValue)}
            </span>
          )}
        </div>

        {error && <ErrorMessage message={error} />}

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-md bg-primary px-4 py-3 text-sm font-medium text-on-primary disabled:opacity-50"
        >
          {saving ? 'Сохранение…' : 'Сохранить'}
        </button>
        {sessionId != null && (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="rounded-md border border-outline px-4 py-3 text-sm text-error"
          >
            Удалить
          </button>
        )}
      </div>

      {guard.isBlocked && (
        <UnsavedChangesDialog onSaveAndLeave={handleSaveAndLeave} onLeave={guard.leave} onStay={guard.stay} error={error} />
      )}
      {confirmDelete && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-fg/40 p-4">
          <div className="w-full max-w-sm rounded-lg bg-surface p-4">
            <h3 className="text-lg font-medium text-fg">Удалить плановую тренировку?</h3>
            <p className="mt-2 text-sm text-on-surface-variant">
              Выполненная по ней тренировка останется, привязка снимется.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="flex-1 rounded-md border border-outline px-4 py-2 text-sm text-fg"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="flex-1 rounded-md bg-error px-4 py-2 text-sm text-on-error"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
