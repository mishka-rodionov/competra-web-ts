import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { diaryRepository } from '../api/diaryRepository'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import {
  formatDistanceKm,
  rpeLabel,
  skiStyleLabel,
  sportTypeLabel,
  workoutTypeLabel,
  sourceDetailText,
} from '../features/diary/labels'
import { usePlannedSessions, useSaveWorkoutPatch, useWorkout, useWorkouts } from '../features/diary/hooks'
import {
  competitionResultsPath,
  plannedTargetsText,
  plannedTitle,
  raceResultLine,
  workoutFactText,
} from '../features/diary/diaryFormat'
import { LinkToPlanDialog, RpePicker } from '../features/diary/PlanViews'
import { linkCandidates } from '../lib/diaryPlan'
import { sessionRpe, workoutTrimp } from '../lib/trainingLoad'
import { HeartRateChart, TimeInZones } from '../features/diary/HeartRateViews'
import { manualZonesOf } from '../lib/diaryZones'
import { AzimuthAnalysis } from '../features/diary/AzimuthAnalysis'
import { LapsTable } from '../features/diary/LapsTable'
import { useUserProfile } from '../features/profile/hooks'
import { HeartRateCodec, heartRateZones, timeInZonesSec } from '../lib/heartRate'
import { formatTime, toLocaleDateString } from '../lib/dateUtils'
import { analytics } from '../lib/analytics/analytics'
import { AnalyticsEvents } from '../lib/analytics/events'

export function WorkoutDetailPage() {
  const { id } = useParams<{ id: string }>()
  const workoutId = Number(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const { data: workout, isLoading, isError, error } = useWorkout(workoutId)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const { data: profile } = useUserProfile()
  const { data: plannedSessions } = usePlannedSessions()
  const { data: allWorkouts } = useWorkouts()
  const saveWorkoutPatch = useSaveWorkoutPatch()
  const [linkOpen, setLinkOpen] = useState(false)
  const [editingRpe, setEditingRpe] = useState(false)
  const [planError, setPlanError] = useState<string | null>(null)

  // Зоны — по текущим ЧСС профиля (не по значениям на момент тренировки), как на Android.
  const heartRate = useMemo(() => {
    if (!workout?.heartRateEncoded) return null
    const samples = HeartRateCodec.decode(workout.startedAt ?? 0, workout.heartRateEncoded)
    if (samples.length === 0) return null
    const zones = heartRateZones(profile?.maxHeartRate, profile?.restingHeartRate, profile?.birthDate)
    return { samples, zones, timeInZones: zones ? timeInZonesSec(samples, zones) : [] }
  }, [workout, profile])

  // Время по зонам вручную (этап 4е) — показывается только у тренировки без пульса.
  const manualZones = manualZonesOf(workout?.manualZoneSeconds)

  const plan =
    workout?.plannedSessionId != null
      ? plannedSessions?.find((s) => s.id === workout.plannedSessionId)
      : undefined
  const candidates = useMemo(
    () => (workout && linkOpen ? linkCandidates(workout, plannedSessions ?? [], allWorkouts ?? []) : []),
    [workout, linkOpen, plannedSessions, allWorkouts],
  )
  const srpe = workout ? sessionRpe(workout) : null
  const trimpValue = workout && heartRate?.zones ? workoutTrimp(workout, heartRate.zones) : null
  // «, 71 % в Z2» — доля времени в целевой зоне плана.
  const zoneShare = (() => {
    if (
      !plan ||
      plan.targetIntensityType !== 'HEART_RATE_ZONE' ||
      plan.targetIntensityValue == null ||
      !heartRate?.zones
    )
      return ''
    const total = heartRate.timeInZones.reduce((a, b) => a + b, 0)
    if (total <= 0) return ''
    return `, ${Math.round(((heartRate.timeInZones[plan.targetIntensityValue] ?? 0) * 100) / total)} % в Z${plan.targetIntensityValue}`
  })()

  async function patchWorkout(patch: Parameters<typeof saveWorkoutPatch>[1]): Promise<boolean> {
    if (!workout) return false
    setPlanError(null)
    const ok = await saveWorkoutPatch(workout, patch)
    if (!ok) setPlanError('Не удалось сохранить')
    return ok
  }

  async function handleDelete() {
    const result = await diaryRepository.deleteWorkout(workoutId)
    if (result.kind === 'success') {
      if (workout) analytics.trackEvent(AnalyticsEvents.diaryWorkoutDeleted(workout.sportType))
      await queryClient.invalidateQueries({ queryKey: ['workouts'] })
      navigate('/diary')
    } else {
      setDeleteError('Не удалось удалить тренировку')
      setShowDeleteConfirm(false)
    }
  }

  const isPlanned = workout?.status === 'PLANNED'
  const dateMillis = workout?.startedAt ?? workout?.scheduledDate

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <header className="flex items-center gap-2 border-b border-outline-variant px-2 py-3">
        <button type="button" onClick={() => navigate('/diary')} aria-label="Назад" className="px-2 text-xl">
          ←
        </button>
        <h1 className="text-lg font-medium">{workout ? sportTypeLabel(workout.sportType) : 'Тренировка'}</h1>
      </header>

      {isLoading ? (
        <Loading />
      ) : isError || !workout ? (
        <ErrorMessage message={isError ? (error as Error).message : 'Тренировка не найдена'} />
      ) : (
        <div className="flex flex-col gap-2 p-4">
          <DetailRow
            label={isPlanned ? 'Запланирована на' : 'Дата'}
            value={dateMillis != null ? toLocaleDateString(dateMillis) : '—'}
          />

          {!isPlanned && (
            <>
              {workout.durationSeconds != null && (
                <DetailRow label="Длительность" value={formatTime(workout.durationSeconds)} />
              )}
              {workout.distanceMeters != null && (
                <DetailRow label="Дистанция" value={formatDistanceKm(workout.distanceMeters)} />
              )}
              {workout.elevationGainMeters != null && (
                <DetailRow label="Набор высоты" value={`${workout.elevationGainMeters} м`} />
              )}
              {workout.avgHeartRate != null && (
                <DetailRow label="Средний пульс" value={`${workout.avgHeartRate} уд/мин`} />
              )}
              {workout.maxHeartRate != null && (
                <DetailRow label="Максимальный пульс" value={`${workout.maxHeartRate} уд/мин`} />
              )}
              {workout.runDetails?.cadenceSpm != null && (
                <DetailRow label="Каденс" value={`${workout.runDetails.cadenceSpm} шаг/мин`} />
              )}
              {workout.bikeDetails?.cadenceRpm != null && (
                <DetailRow label="Каденс" value={`${workout.bikeDetails.cadenceRpm} об/мин`} />
              )}
              {workout.bikeDetails?.powerWatts != null && (
                <DetailRow label="Мощность" value={`${workout.bikeDetails.powerWatts} Вт`} />
              )}
              {workout.skiDetails?.style && (
                <DetailRow label="Стиль" value={skiStyleLabel(workout.skiDetails.style)} />
              )}
            </>
          )}

          {!isPlanned && workout.workoutType && (
            <DetailRow label="Тип тренировки" value={workoutTypeLabel(workout.workoutType)} />
          )}

          {sourceDetailText(workout) && <DetailRow label="Источник" value={sourceDetailText(workout) ?? ''} />}

          {!isPlanned && raceResultLine(workout) && (
            <div className="mt-2 flex flex-col gap-1 rounded-lg border border-outline-variant bg-surface p-4">
              <DetailRow label="Результат старта" value={raceResultLine(workout) ?? ''} />
              {workout.sourceCompetitionId && (
                <Link to={competitionResultsPath(workout.sourceCompetitionId)} className="text-sm text-primary">
                  Результаты соревнования
                </Link>
              )}
            </div>
          )}

          {!isPlanned && (
            <div className="mt-2 flex flex-col gap-2 rounded-lg border border-outline-variant bg-surface p-4">
              {plan ? (
                <>
                  <DetailRow label="По плану" value={plannedTitle(plan)} />
                  {plannedTargetsText(plan) && (
                    <DetailRow
                      label="План → факт"
                      value={`${plannedTargetsText(plan)} → ${workoutFactText(workout)}${zoneShare}`}
                    />
                  )}
                  <div className="flex gap-3">
                    <Link to={`/diary/plan/${plan.id}/edit`} className="text-sm text-primary">
                      Открыть план
                    </Link>
                    <button
                      type="button"
                      onClick={() => patchWorkout({ plannedSessionId: null })}
                      className="text-sm text-primary"
                    >
                      Отвязать
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setLinkOpen(true)}
                  className="self-start text-sm text-primary"
                >
                  Привязать к плану
                </button>
              )}

              <div className="flex items-center justify-between">
                <span className="text-base text-on-surface-variant">Как тяжело было? (RPE)</span>
                <span className="flex items-center gap-2 text-base text-fg">
                  {workout.rpe != null ? `${workout.rpe} — ${rpeLabel(workout.rpe)}` : 'не поставлено'}
                  <button
                    type="button"
                    onClick={() => setEditingRpe((v) => !v)}
                    className="text-sm text-primary"
                  >
                    {workout.rpe == null ? 'Поставить' : 'Изменить'}
                  </button>
                </span>
              </div>
              {editingRpe && (
                <RpePicker
                  value={workout.rpe ?? null}
                  onChange={async (rpe) => {
                    if (await patchWorkout({ rpe })) {
                      if (rpe != null) analytics.trackEvent(AnalyticsEvents.diaryWorkoutRpeSet(rpe, 'editor'))
                      setEditingRpe(false)
                    }
                  }}
                />
              )}
              {srpe != null && <DetailRow label="Нагрузка (sRPE = RPE × минуты)" value={String(srpe)} />}
              {trimpValue != null && (
                <DetailRow label="TRIMP (минуты в зоне × номер зоны)" value={String(trimpValue)} />
              )}
              {planError && <ErrorMessage message={planError} />}
            </div>
          )}

          {!isPlanned && heartRate && (
            <div className="mt-2 flex flex-col gap-3 rounded-lg border border-outline-variant bg-surface p-4">
              <h2 className="text-base font-medium text-fg">Пульс</h2>
              <HeartRateChart samples={heartRate.samples} zones={heartRate.zones} />
              {heartRate.zones ? (
                <>
                  <h3 className="text-sm font-medium text-fg">Время в зонах</h3>
                  {heartRate.zones.isMaxEstimated && (
                    <p className="text-sm text-on-surface-variant">
                      ЧСС макс — оценка по возрасту: {heartRate.zones.maxHeartRate}
                    </p>
                  )}
                  <TimeInZones secondsByZone={heartRate.timeInZones} zones={heartRate.zones} />
                </>
              ) : (
                <p className="text-sm text-on-surface-variant">
                  Укажите ЧСС макс или дату рождения в профиле, чтобы видеть время в пульсовых зонах.
                </p>
              )}
              <Link to="/profile/edit" className="text-sm text-primary">
                Настроить зоны
              </Link>
            </div>
          )}

          {!isPlanned && !heartRate && manualZones && (
            <div className="mt-2 flex flex-col gap-3 rounded-lg border border-outline-variant bg-surface p-4">
              <h2 className="text-base font-medium text-fg">Время по зонам</h2>
              <p className="text-sm text-on-surface-variant">Введено вручную</p>
              <TimeInZones secondsByZone={[0, ...manualZones]} zones={null} />
            </div>
          )}

          {!isPlanned && workout.laps && workout.laps.length > 0 && (
            <LapsTable laps={workout.laps} sportType={workout.sportType} />
          )}

          {!isPlanned && workout.trainingKind === 'AZIMUTH' && <AzimuthAnalysis workout={workout} />}

          {workout.notes?.trim() && (
            <div className="mt-2 flex flex-col gap-1">
              <span className="text-sm text-on-surface-variant">Заметка</span>
              <p className="text-base text-fg">{workout.notes}</p>
            </div>
          )}

          {deleteError && <ErrorMessage message={deleteError} />}

          <div className="mt-2 flex flex-wrap gap-2">
            {workout.trackEncoded && (
              <button
                type="button"
                onClick={() => navigate(`/diary/${workout.id}/track`)}
                className="rounded-md border border-outline px-3 py-1.5 text-sm text-fg"
              >
                Посмотреть трек
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate(`/diary/${workout.id}/edit`)}
              className="rounded-md border border-outline px-3 py-1.5 text-sm text-fg"
            >
              Редактировать
            </button>
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="rounded-md border border-outline px-3 py-1.5 text-sm text-error"
            >
              Удалить
            </button>
          </div>
        </div>
      )}

      {linkOpen && workout && (
        <LinkToPlanDialog
          candidates={candidates}
          onDismiss={() => setLinkOpen(false)}
          onLink={async (session) => {
            setLinkOpen(false)
            if (
              await patchWorkout({
                plannedSessionId: session.id,
                workoutType: workout.workoutType ?? session.workoutType,
              })
            ) {
              analytics.trackEvent(AnalyticsEvents.diaryWorkoutLinkedToPlan('detail'))
            }
          }}
        />
      )}

      {showDeleteConfirm && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-fg/40 p-4">
          <div className="w-full max-w-sm rounded-lg bg-surface p-4">
            <h3 className="text-lg font-medium text-fg">Удалить тренировку?</h3>
            <p className="mt-2 text-sm text-on-surface-variant">Действие необратимо.</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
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

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-base text-on-surface-variant">{label}</span>
      <span className="text-base text-fg">{value}</span>
    </div>
  )
}
