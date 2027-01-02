import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { diaryRepository } from '../api/diaryRepository'
import { useIsLoggedIn } from '../auth/useIsLoggedIn'
import { BackButton } from '../components/BackButton'
import { ErrorMessage } from '../components/ErrorMessage'
import { LabeledSelect } from '../components/LabeledSelect'
import { Loading } from '../components/Loading'
import { TextInput } from '../components/TextInput'
import { UnsavedChangesDialog } from '../components/UnsavedChangesDialog'
import { AuthFlow } from '../features/auth/AuthFlow'
import { usePlannedSessions, useSaveWorkoutPatch, useWorkout, useWorkouts } from '../features/diary/hooks'
import {
  SKI_STYLE_OPTIONS,
  SPORT_TYPE_OPTIONS,
  WORKOUT_TYPE_OPTIONS,
  hasDistance,
  hasRunDetails,
} from '../features/diary/labels'
import { plannedTitle } from '../features/diary/diaryFormat'
import { PlanPromptDialog, RpePicker } from '../features/diary/PlanViews'
import { ManualZonesInput } from '../features/diary/ZonesViews'
import { EMPTY_MANUAL_ZONE_INPUTS, manualZoneInputsOf, manualZoneSecondsOf } from '../features/diary/zonesFormat'
import { useLeaveGuard } from '../lib/useLeaveGuard'
import { validateManualZones } from '../lib/diaryZones'
import { planPromptCandidates } from '../lib/diaryPlan'
import { localDateOf } from '../lib/diaryStats'
import type { PlannedSession } from '../types/plannedSession'
import { parseGpxTrackPoints } from '../lib/gpxParser'
import { TrackCodec } from '../lib/trackCodec'
import type { Workout } from '../types/workout'
import { analytics } from '../lib/analytics/analytics'
import { AnalyticsEvents } from '../lib/analytics/events'

interface FormState {
  sportType: string
  status: string
  dateStr: string
  durationH: string
  durationM: string
  durationS: string
  distanceKm: string
  elevationGain: string
  notes: string
  cadenceSpm: string
  cadenceRpm: string
  powerWatts: string
  skiStyle: string
  trackEncoded: string | null
  /** Пульс с Android-пульсометра — в вебе не редактируется, при сохранении передаётся как был. */
  heartRateEncoded: string | null
  avgHeartRate: number | null
  maxHeartRate: number | null
  /** Тип тренировки; '' — не указан. */
  workoutType: string
  rpe: number | null
  /** Плановая, по которой записана тренировка (серверный id). */
  plannedSessionId: number | null
  /** Минуты Z1..Z5, введённые вручную (этап 4е); поле — только у тренировки без пульса. */
  manualZoneInputs: string[]
}

const INITIAL_FORM: FormState = {
  sportType: 'RUNNING',
  status: 'COMPLETED',
  dateStr: '',
  durationH: '',
  durationM: '',
  durationS: '',
  distanceKm: '',
  elevationGain: '',
  notes: '',
  cadenceSpm: '',
  cadenceRpm: '',
  powerWatts: '',
  skiStyle: 'CLASSIC',
  trackEncoded: null,
  heartRateEncoded: null,
  avgHeartRate: null,
  maxHeartRate: null,
  workoutType: '',
  rpe: null,
  plannedSessionId: null,
  manualZoneInputs: EMPTY_MANUAL_ZONE_INPUTS,
}

function formFromWorkout(w: Workout): FormState {
  const dateMillis = w.startedAt ?? w.scheduledDate
  return {
    sportType: w.sportType,
    status: w.status,
    // День — в поясе браузера (раньше брался день UTC и в западных поясах съезжал на сутки).
    dateStr: dateMillis != null ? localDateOf(dateMillis) : '',
    durationH: w.durationSeconds != null ? String(Math.floor(w.durationSeconds / 3600)) : '',
    durationM: w.durationSeconds != null ? String(Math.floor((w.durationSeconds % 3600) / 60)) : '',
    durationS: w.durationSeconds != null ? String(w.durationSeconds % 60) : '',
    distanceKm: w.distanceMeters != null ? String(w.distanceMeters / 1000) : '',
    elevationGain: w.elevationGainMeters != null ? String(w.elevationGainMeters) : '',
    notes: w.notes ?? '',
    cadenceSpm: w.runDetails?.cadenceSpm != null ? String(w.runDetails.cadenceSpm) : '',
    cadenceRpm: w.bikeDetails?.cadenceRpm != null ? String(w.bikeDetails.cadenceRpm) : '',
    powerWatts: w.bikeDetails?.powerWatts != null ? String(w.bikeDetails.powerWatts) : '',
    skiStyle: w.skiDetails?.style ?? 'CLASSIC',
    trackEncoded: w.trackEncoded,
    heartRateEncoded: w.heartRateEncoded ?? null,
    avgHeartRate: w.avgHeartRate ?? null,
    maxHeartRate: w.maxHeartRate ?? null,
    workoutType: w.workoutType ?? '',
    rpe: w.rpe ?? null,
    plannedSessionId: w.plannedSessionId ?? null,
    manualZoneInputs: manualZoneInputsOf(w.manualZoneSeconds),
  }
}

export function WorkoutEditorPage() {
  const { id } = useParams<{ id: string }>()
  const workoutId = id != null ? Number(id) : null
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isLoggedIn = useIsLoggedIn()

  const { data: existingWorkout, isLoading: workoutLoading } = useWorkout(workoutId ?? -1)
  const { data: allWorkouts } = useWorkouts()
  const { data: plannedSessions } = usePlannedSessions()
  const saveWorkoutPatch = useSaveWorkoutPatch()
  const [searchParams] = useSearchParams()
  // «Добавить тренировку за этот день» из календаря: /diary/create?date=YYYY-MM-DD;
  // «Записать» на плановой: /diary/create?plannedSessionId=…
  const planIdParam = searchParams.get('plannedSessionId')
  const planFromParam =
    planIdParam != null ? plannedSessions?.find((s) => s.id === Number(planIdParam)) : undefined
  const [form, setForm] = useState<FormState>(() => {
    const date = searchParams.get('date')
    return {
      ...INITIAL_FORM,
      dateStr: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : localDateOf(Date.now()),
    }
  })
  // С чем сравнивать правки: форма при открытии. Подставленное само (день, план) правкой не считается.
  const [savedForm, setSavedForm] = useState(form)
  const guard = useLeaveGuard(isLoggedIn && JSON.stringify(form) !== JSON.stringify(savedForm))
  const [loadedPlanId, setLoadedPlanId] = useState<number | null>(null)
  if (workoutId == null && planFromParam && planFromParam.id !== loadedPlanId) {
    setLoadedPlanId(planFromParam.id)
    const planFields = {
      sportType: planFromParam.sportType,
      workoutType: planFromParam.workoutType,
      dateStr: planFromParam.plannedDate,
      plannedSessionId: planFromParam.id,
    }
    setForm((prev) => ({ ...prev, ...planFields }))
    setSavedForm((prev) => ({ ...prev, ...planFields }))
  }
  const [planPrompt, setPlanPrompt] = useState<{ workoutId: number; candidates: PlannedSession[] } | null>(
    null,
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [zonesError, setZonesError] = useState<string | null>(null)

  // Инициализация формы данными тренировки во время рендера (не в эффекте) — тот же паттерн,
  // что и в RatingFormPage: React-рекомендуемый способ синхронизировать состояние с пропом.
  const [loadedWorkoutId, setLoadedWorkoutId] = useState<number | null>(null)
  if (existingWorkout && existingWorkout.id !== loadedWorkoutId) {
    setLoadedWorkoutId(existingWorkout.id)
    setForm(formFromWorkout(existingWorkout))
    setSavedForm(formFromWorkout(existingWorkout))
  }

  if (!isLoggedIn) {
    return <AuthFlow onLoginSuccess={() => {}} />
  }
  // Старые ссылки «Запланировать» (`?status=PLANNED`) ведут в редактор плановой тренировки.
  if (workoutId == null && searchParams.get('status') === 'PLANNED') {
    const date = searchParams.get('date')
    return <Navigate to={`/diary/plan/create${date ? `?date=${date}` : ''}`} replace />
  }
  if (workoutId != null && workoutLoading) return <Loading />

  function patch(p: Partial<FormState>) {
    setForm((prev) => ({ ...prev, ...p }))
  }

  function totalDurationSeconds(): number | null {
    if (!form.durationH && !form.durationM && !form.durationS) return null
    const h = parseInt(form.durationH, 10) || 0
    const m = parseInt(form.durationM, 10) || 0
    const s = parseInt(form.durationS, 10) || 0
    return h * 3600 + m * 60 + s
  }

  async function handlePickGpx(file: File) {
    const content = await file.text()
    const points = parseGpxTrackPoints(content)
    if (points.length > 0) {
      const startedAtMs = form.dateStr ? new Date(`${form.dateStr}T12:00`).getTime() : Date.now()
      patch({ trackEncoded: TrackCodec.encode(startedAtMs, points) })
    }
  }

  /** Сохраняет форму; `openSaved` — куда перейти после сохранения. false — сохранить не удалось. */
  async function save(openSaved: (savedId: number | undefined) => void): Promise<boolean> {
    if (!form.dateStr) {
      setError('Укажите дату')
      return false
    }
    // Новая — полдень местного дня (день не съезжает в другом поясе, как на Android); правка без смены
    // дня сохраняет время начала.
    const existingDay = existingWorkout?.startedAt != null ? localDateOf(existingWorkout.startedAt) : null
    const dateMillis =
      existingDay === form.dateStr && existingWorkout?.startedAt != null
        ? existingWorkout.startedAt
        : new Date(`${form.dateStr}T12:00`).getTime()
    // Статуса «Запланирована» больше нет: план — отдельная плановая тренировка.
    const withDistance = hasDistance(form.sportType)
    // Ручные зоны — только без пульса; с пульсом сохранённые не трогаем (пульс главнее, этап 4е).
    const hasHeartRate = form.heartRateEncoded != null
    const manualZoneSeconds = hasHeartRate ? (existingWorkout?.manualZoneSeconds ?? null) : manualZoneSecondsOf(form.manualZoneInputs)
    if (!hasHeartRate && manualZoneSeconds) {
      const zonesProblem = validateManualZones(manualZoneSeconds, totalDurationSeconds())
      setZonesError(zonesProblem)
      if (zonesProblem) return false
    }
    setError(null)
    setSaving(true)

    const result = await diaryRepository.saveWorkout({
      workoutId,
      sportType: form.sportType,
      status: 'COMPLETED',
      scheduledDate: null,
      startedAt: dateMillis,
      durationSeconds: totalDurationSeconds(),
      distanceMeters: withDistance && form.distanceKm ? Math.round(parseFloat(form.distanceKm) * 1000) : null,
      elevationGainMeters: withDistance && form.elevationGain ? parseInt(form.elevationGain, 10) : null,
      plannedSessionId: form.plannedSessionId,
      workoutType: form.workoutType || null,
      rpe: form.rpe,
      manualZoneSeconds,
      // Новая из веба — «вручную»; у существующей источник не меняем (тренировку-старт держит сервер).
      source: workoutId == null ? 'MANUAL' : null,
      notes: form.notes.trim() || null,
      trackEncoded: form.trackEncoded,
      heartRateEncoded: form.heartRateEncoded,
      avgHeartRate: form.avgHeartRate,
      maxHeartRate: form.maxHeartRate,
      runDetails: hasRunDetails(form.sportType)
        ? { cadenceSpm: form.cadenceSpm ? parseInt(form.cadenceSpm, 10) : null }
        : null,
      bikeDetails:
        form.sportType === 'CYCLING'
          ? {
              cadenceRpm: form.cadenceRpm ? parseInt(form.cadenceRpm, 10) : null,
              powerWatts: form.powerWatts ? parseInt(form.powerWatts, 10) : null,
            }
          : null,
      skiDetails: form.sportType === 'SKIING' ? { style: form.skiStyle } : null,
    })

    if (result.kind === 'success') {
      analytics.trackEvent(
        AnalyticsEvents.diaryWorkoutSaved(
          form.sportType,
          'COMPLETED',
          workoutId == null,
          form.heartRateEncoded != null,
        ),
      )
      if (form.rpe != null && form.rpe !== (existingWorkout?.rpe ?? null))
        analytics.trackEvent(AnalyticsEvents.diaryWorkoutRpeSet(form.rpe, 'editor'))
      if (workoutId == null && form.plannedSessionId != null)
        analytics.trackEvent(AnalyticsEvents.diaryWorkoutLinkedToPlan('started_from_plan'))
      const saved = result.data[0]
      await queryClient.invalidateQueries({ queryKey: ['workouts'] })
      // Новая тренировка без плана, а на её день есть плановые того же вида — «Это тренировка по плану?».
      const candidates =
        saved && workoutId == null && form.plannedSessionId == null
          ? planPromptCandidates(saved, plannedSessions ?? [], allWorkouts ?? [])
          : []
      guard.allowLeave()
      if (saved && candidates.length > 0) {
        setSaving(false)
        // «Сохранить и выйти» тоже сначала спрашивает про план — как в Android.
        if (guard.isBlocked) guard.stay()
        setPlanPrompt({ workoutId: saved.id, candidates })
      } else openSaved(saved?.id)
      return true
    }
    setError(result.message)
    setSaving(false)
    return false
  }

  function handleSave() {
    return save((savedId) => navigate(savedId != null ? `/diary/${savedId}` : '/diary'))
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <header className="flex items-center gap-1 border-b border-outline-variant px-1 py-1">
        <BackButton onClick={() => navigate(-1)} />
        <h1 className="text-lg font-medium">
          {workoutId == null ? 'Новая тренировка' : 'Редактирование тренировки'}
        </h1>
      </header>
      {guard.isBlocked && (
        <UnsavedChangesDialog
          onSaveAndLeave={() => save(guard.leave)}
          onLeave={guard.leave}
          onStay={guard.stay}
          error={zonesError ?? error}
        />
      )}
      {planPrompt && (
        <PlanPromptDialog
          candidates={planPrompt.candidates}
          onLink={async (session) => {
            const saved = (await queryClient.fetchQuery({ queryKey: ['workouts'] }).catch(() => null)) as
              Workout[] | null
            const workout = saved?.find((w) => w.id === planPrompt.workoutId)
            if (
              workout &&
              (await saveWorkoutPatch(workout, {
                plannedSessionId: session.id,
                workoutType: workout.workoutType ?? session.workoutType,
              }))
            ) {
              analytics.trackEvent(AnalyticsEvents.diaryWorkoutLinkedToPlan('save_prompt'))
            }
            navigate(`/diary/${planPrompt.workoutId}`)
          }}
          onDismiss={() => navigate(`/diary/${planPrompt.workoutId}`)}
        />
      )}

      <div className="flex flex-col gap-4 p-4">
        {form.plannedSessionId != null && (
          <p className="text-sm text-primary">
            По плану:{' '}
            {(() => {
              const plan = plannedSessions?.find((s) => s.id === form.plannedSessionId)
              return plan ? plannedTitle(plan) : 'плановая тренировка'
            })()}
          </p>
        )}

        <LabeledSelect
          label="Вид спорта"
          value={form.sportType}
          options={SPORT_TYPE_OPTIONS}
          onChange={(sportType) => patch({ sportType })}
        />

        <LabeledSelect
          label="Тип тренировки"
          value={form.workoutType}
          options={[['', 'Не указан'] as [string, string], ...WORKOUT_TYPE_OPTIONS]}
          onChange={(workoutType) => patch({ workoutType })}
        />

        <label className="flex flex-col gap-1">
          <span className="text-sm text-on-surface-variant">Дата</span>
          <input
            type="date"
            value={form.dateStr}
            onChange={(e) => patch({ dateStr: e.target.value })}
            className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
          />
        </label>

        <>
          <h2 className="text-base font-medium text-fg">Длительность</h2>
          <div className="flex gap-2">
            <input
              value={form.durationH}
              onChange={(e) => patch({ durationH: e.target.value.replace(/\D/g, '') })}
              placeholder="Ч"
              inputMode="numeric"
              className="w-1/3 rounded-md border border-outline bg-surface px-3 py-2 text-fg"
            />
            <input
              value={form.durationM}
              onChange={(e) => patch({ durationM: e.target.value.replace(/\D/g, '') })}
              placeholder="М"
              inputMode="numeric"
              className="w-1/3 rounded-md border border-outline bg-surface px-3 py-2 text-fg"
            />
            <input
              value={form.durationS}
              onChange={(e) => patch({ durationS: e.target.value.replace(/\D/g, '') })}
              placeholder="С"
              inputMode="numeric"
              className="w-1/3 rounded-md border border-outline bg-surface px-3 py-2 text-fg"
            />
          </div>

          {hasDistance(form.sportType) && (
            <>
              <TextInput
                label="Дистанция, км"
                value={form.distanceKm}
                onChange={(v) => patch({ distanceKm: v.replace(/[^\d.]/g, '') })}
              />
              <TextInput
                label="Набор высоты, м"
                value={form.elevationGain}
                onChange={(v) => patch({ elevationGain: v.replace(/\D/g, '') })}
              />
            </>
          )}

          {hasRunDetails(form.sportType) && (
            <TextInput
              label="Каденс, шаг/мин"
              value={form.cadenceSpm}
              onChange={(v) => patch({ cadenceSpm: v.replace(/\D/g, '') })}
            />
          )}
          {form.sportType === 'CYCLING' && (
            <>
              <TextInput
                label="Каденс, об/мин"
                value={form.cadenceRpm}
                onChange={(v) => patch({ cadenceRpm: v.replace(/\D/g, '') })}
              />
              <TextInput
                label="Мощность, Вт"
                value={form.powerWatts}
                onChange={(v) => patch({ powerWatts: v.replace(/\D/g, '') })}
              />
            </>
          )}
          {form.sportType === 'SKIING' && (
            <LabeledSelect
              label="Стиль"
              value={form.skiStyle}
              options={SKI_STYLE_OPTIONS}
              onChange={(skiStyle) => patch({ skiStyle })}
            />
          )}

          <div className="flex flex-col gap-2">
            <h2 className="text-base font-medium text-fg">Как тяжело было? (RPE)</h2>
            <RpePicker value={form.rpe} onChange={(rpe) => patch({ rpe })} />
          </div>

          {form.heartRateEncoded == null && (
            <ManualZonesInput
              inputs={form.manualZoneInputs}
              onChange={(manualZoneInputs) => {
                patch({ manualZoneInputs })
                setZonesError(null)
              }}
              durationSeconds={totalDurationSeconds()}
              workoutType={form.workoutType || null}
              error={zonesError}
            />
          )}

          <div className="flex flex-col gap-2">
            <h2 className="text-base font-medium text-fg">Трек</h2>
            {form.trackEncoded && (
              <p className="text-sm text-on-surface-variant">
                Трек загружен: {form.trackEncoded.split(';').length} точек
              </p>
            )}
            <div className="flex gap-2">
              <label className="cursor-pointer rounded-md border border-outline px-3 py-1.5 text-sm text-fg">
                Импортировать GPX
                <input
                  type="file"
                  accept=".gpx"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) handlePickGpx(file)
                  }}
                />
              </label>
              {form.trackEncoded && (
                <button
                  type="button"
                  onClick={() => patch({ trackEncoded: null })}
                  className="rounded-md border border-outline px-3 py-1.5 text-sm text-error"
                >
                  Убрать трек
                </button>
              )}
            </div>
          </div>
        </>

        <TextInput label="Заметка" multiline value={form.notes} onChange={(notes) => patch({ notes })} />

        {error && <ErrorMessage message={error} />}

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-md bg-primary px-4 py-3 text-sm font-medium text-on-primary disabled:opacity-50"
        >
          {saving ? 'Сохранение…' : 'Сохранить'}
        </button>
      </div>
    </div>
  )
}
