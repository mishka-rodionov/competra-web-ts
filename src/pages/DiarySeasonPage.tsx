import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { seasonRepository } from '../api/seasonRepository'
import { useIsLoggedIn } from '../auth/useIsLoggedIn'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import { AuthFlow } from '../features/auth/AuthFlow'
import { BlockEditorDialog } from '../features/diary/BlockEditorDialog'
import { formatTotalDuration } from '../features/diary/diaryFormat'
import { usePlanTemplates, usePlannedSessions, useSeasons, useTrainingBlocks, useWorkouts } from '../features/diary/hooks'
import { BlockTemplateFill } from '../features/diary/BlockTemplateFill'
import { planTemplateRepository } from '../api/planTemplateRepository'
import { templateVolumeSeconds } from '../lib/weekPlanning'
import { sportColor, sportTypeLabel } from '../features/diary/labels'
import { PHASE_COLORS, PHASE_LABELS, blockSummaryText } from '../features/diary/seasonFormat'
import { ZoneTargetBars } from '../features/diary/ZonesViews'
import { useUserProfile } from '../features/profile/hooks'
import { blockZoneComparison, weekZoneComparison } from '../lib/diaryZones'
import { heartRateZones } from '../lib/heartRate'
import { analytics } from '../lib/analytics/analytics'
import { AnalyticsEvents } from '../lib/analytics/events'
import { linkedWorkouts } from '../lib/diaryPlan'
import { addDays, today, workoutLocalDate } from '../lib/diaryStats'
import { blockProgress, defaultSeason, mondayOf, overlappingBlockIds, seasonWeeks, type SeasonWeek } from '../lib/seasonPlan'
import { dailyLoads, formSeries, roundHalfUp, rpeCalibration } from '../lib/trainingForm'
import type { PlannedSession } from '../types/plannedSession'
import type { Season, TrainingBlock } from '../types/season'

const WEEK_PX = 26
const CHART_H = 200

interface SeasonDraft {
  id: number | null
  title: string
  startDate: string
  endDate: string
  goal: string
}

/**
 * «Сезон» (`/diary/season`, этап 3а): годовой график по неделям — факт заливкой по видам спорта, план пунктирным
 * контуром, цель блока чертой, полоса фаз, флажки стартов по приоритету, линия фитнеса; блоки с итогами.
 */
export function DiarySeasonPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isLoggedIn = useIsLoggedIn()
  const { data: seasons, isLoading, isError, error } = useSeasons()
  const { data: blocks } = useTrainingBlocks()
  const { data: workouts } = useWorkouts()
  const { data: plan } = usePlannedSessions()
  const { data: templates } = usePlanTemplates()
  const { data: profile } = useUserProfile()
  const todayDate = today()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [draft, setDraft] = useState<SeasonDraft | null>(null)
  const [editing, setEditing] = useState<{ block: TrainingBlock | null; start: string } | null>(null)
  const [selectedWeek, setSelectedWeek] = useState<SeasonWeek<TrainingBlock, PlannedSession> | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const season: Season | null =
    seasons?.find((s) => s.id === selectedId) ??
    seasons?.find((s) => s.startDate <= todayDate && s.endDate >= todayDate) ??
    seasons?.[0] ??
    null

  const seasonBlocks = useMemo(
    () =>
      (blocks ?? []).filter(
        (b) =>
          season &&
          (b.seasonId === season.id || (b.seasonId == null && b.endDate >= season.startDate && b.startDate <= season.endDate)),
      ),
    [blocks, season],
  )

  const weeks = useMemo(() => {
    if (!season || !workouts) return []
    const calibration = rpeCalibration(workouts)
    const loads = dailyLoads(workouts, calibration)
    const form = formSeries(loads, addDays(season.startDate, -7), todayDate < season.endDate ? todayDate : season.endDate)
    const ctlByDay = new Map(form.map((d) => [d.date, d.ctl]))
    const facts = workouts
      .filter((w) => w.status === 'COMPLETED')
      .map((w) => ({ sportType: w.sportType, durationSeconds: w.durationSeconds, day: workoutLocalDate(w) }))
    const linked = new Set(linkedWorkouts(workouts).keys())
    return seasonWeeks(season, facts, plan ?? [], seasonBlocks, ctlByDay, linked)
  }, [season, workouts, plan, seasonBlocks, todayDate])

  // Интенсивность против цели блока (этап 4е): по пульсу и ручным зонам.
  const zones = useMemo(
    () => heartRateZones(profile?.maxHeartRate, profile?.restingHeartRate, profile?.birthDate),
    [profile?.maxHeartRate, profile?.restingHeartRate, profile?.birthDate],
  )
  const blockZones = useMemo(
    () => new Map(seasonBlocks.map((b) => [b.id, blockZoneComparison(b, workouts ?? [], zones, todayDate)])),
    [seasonBlocks, workouts, zones, todayDate],
  )
  const selectedWeekZones = useMemo(
    () =>
      selectedWeek && selectedWeek.monday <= todayDate
        ? weekZoneComparison({ start: selectedWeek.monday, end: addDays(selectedWeek.monday, 6) }, seasonBlocks, workouts ?? [], zones)
        : null,
    [selectedWeek, seasonBlocks, workouts, zones, todayDate],
  )

  useEffect(() => {
    const index = weeks.findIndex((w) => w.monday === mondayOf(todayDate))
    if (index >= 0 && scrollRef.current) {
      scrollRef.current.scrollLeft = index * WEEK_PX - scrollRef.current.clientWidth / 2
    }
  }, [weeks, todayDate])

  if (!isLoggedIn) return <AuthFlow onLoginSuccess={() => {}} />
  if (isLoading) return <Loading />
  if (isError) return <ErrorMessage message={(error as Error).message} />

  function newSeason() {
    const last = [...(seasons ?? [])].sort((a, b) => b.endDate.localeCompare(a.endDate))[0]
    const base = defaultSeason(last ? addDays(last.endDate, 1) : todayDate)
    setDraft({ id: null, title: base.title, startDate: base.startDate, endDate: base.endDate, goal: '' })
  }

  async function saveDraft() {
    if (!draft || !draft.title.trim() || draft.endDate < draft.startDate) return
    const result = await seasonRepository.saveSeason({
      seasonId: draft.id,
      title: draft.title.trim(),
      startDate: draft.startDate,
      endDate: draft.endDate,
      goal: draft.goal.trim() || null,
    })
    if (result.kind === 'success') {
      analytics.trackEvent(AnalyticsEvents.diarySeasonSaved(draft.id == null))
      setSelectedId(result.data[0]?.id ?? null)
      setDraft(null)
      await queryClient.invalidateQueries({ queryKey: ['seasons'] })
    }
  }

  async function deleteSeason() {
    if (!season) return
    await seasonRepository.deleteSeason(season.id)
    setSelectedId(null)
    await queryClient.invalidateQueries({ queryKey: ['seasons'] })
    await queryClient.invalidateQueries({ queryKey: ['training-blocks'] })
  }

  const overlapping = overlappingBlockIds(blocks ?? [])
  const maxSeconds = Math.max(3600, ...weeks.map((w) => Math.max(w.factSeconds, w.planSeconds, w.block?.targetWeeklyDurationSeconds ?? 0)))
  const maxCtl = Math.max(1, ...weeks.map((w) => w.ctl ?? 0))
  const barH = CHART_H - 40
  const y = (s: number) => 20 + barH - (s / maxSeconds) * barH

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col gap-4 bg-bg p-4 text-fg">
      <header className="flex items-center gap-2">
        <button type="button" onClick={() => navigate(-1)} aria-label="Назад" className="px-2 text-xl">
          ←
        </button>
        <h1 className="flex-1 text-lg font-medium">Сезон</h1>
        <button type="button" onClick={newSeason} className="rounded-md border border-outline px-3 py-1.5 text-sm">
          Новый сезон
        </button>
      </header>

      {!season ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm">
            Разметьте сезон блоками по 1–8 недель с фазой и целевым объёмом — годовой график покажет план и факт по неделям.
          </p>
          <button type="button" onClick={newSeason} className="self-start rounded-md bg-primary px-4 py-2 text-sm text-on-primary">
            Создать сезон
          </button>
        </div>
      ) : (
        <>
          {(seasons?.length ?? 0) > 1 && (
            <div className="flex flex-wrap gap-2">
              {seasons!.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedId(s.id)}
                  className={`rounded-full border px-3 py-1 text-sm ${s.id === season.id ? 'border-primary bg-primary text-on-primary' : 'border-outline'}`}
                >
                  {s.title}
                </button>
              ))}
            </div>
          )}
          <div>
            <div className="text-xl font-medium">{season.title}</div>
            <div className="text-sm text-on-surface-variant">
              {season.startDate} — {season.endDate}
              {season.goal ? ` · ${season.goal}` : ''}
            </div>
            <div className="mt-1 flex gap-3 text-sm">
              <button
                type="button"
                className="text-primary"
                onClick={() =>
                  setDraft({ id: season.id, title: season.title, startDate: season.startDate, endDate: season.endDate, goal: season.goal ?? '' })
                }
              >
                Изменить
              </button>
              <button type="button" className="text-error" onClick={deleteSeason}>
                Удалить
              </button>
            </div>
          </div>

          <div ref={scrollRef} className="overflow-x-auto rounded-lg border border-outline-variant bg-surface p-2">
            <svg width={weeks.length * WEEK_PX} height={CHART_H}>
              {weeks.map((w, i) => {
                const x = i * WEEK_PX
                let bottom = 20 + barH
                const bars = Object.entries(w.factBySport).map(([sport, s]) => {
                  const h = (s / maxSeconds) * barH
                  bottom -= h
                  return <rect key={sport} x={x + 5} y={bottom} width={WEEK_PX - 10} height={h} fill={sportColor(sport)} />
                })
                const target = w.block?.targetWeeklyDurationSeconds
                return (
                  <g key={w.monday} onClick={() => setSelectedWeek(w)} style={{ cursor: 'pointer' }}>
                    <rect x={x} y={0} width={WEEK_PX} height={CHART_H} fill="transparent" />
                    {bars}
                    {w.planSeconds > 0 && (
                      <rect
                        x={x + 5}
                        y={y(w.planSeconds)}
                        width={WEEK_PX - 10}
                        height={20 + barH - y(w.planSeconds)}
                        fill="none"
                        stroke="currentColor"
                        strokeOpacity={0.6}
                        strokeDasharray="4 3"
                      />
                    )}
                    {target != null && (
                      <line x1={x + 1} x2={x + WEEK_PX - 1} y1={y(target)} y2={y(target)} stroke="currentColor" strokeWidth={2} />
                    )}
                    {w.block && (
                      <rect x={x} y={CHART_H - 16} width={WEEK_PX} height={8} fill={PHASE_COLORS[w.block.phase] ?? PHASE_COLORS.TRANSITION}>
                        <title>{w.block.title ?? PHASE_LABELS[w.block.phase]}</title>
                      </rect>
                    )}
                    {w.races.map((r, k) => {
                      const size = r.racePriority === 'A' ? 12 : r.racePriority === 'C' ? 6 : 9
                      const color = r.racePriority === 'A' ? 'var(--les-chart-main-race)' : 'var(--les-chart-other-race)'
                      return (
                        <g key={r.id}>
                          <line x1={x + WEEK_PX / 2 + k * 3} x2={x + WEEK_PX / 2 + k * 3} y1={4} y2={18} stroke={color} strokeWidth={2} />
                          <rect x={x + WEEK_PX / 2 + k * 3} y={4} width={size} height={size * 0.7} fill={color}>
                            <title>{r.title ?? 'Старт'}</title>
                          </rect>
                        </g>
                      )
                    })}
                    {w.illnessSkips >= 3 && <circle cx={x + WEEK_PX / 2} cy={CHART_H - 3} r={3} fill="var(--les-chart-illness)" />}
                    {w.monday === mondayOf(todayDate) && (
                      <line x1={x} x2={x} y1={20} y2={20 + barH} stroke="var(--color-primary)" strokeWidth={1.5} />
                    )}
                  </g>
                )
              })}
              <polyline
                fill="none"
                stroke="var(--les-chart-form-fitness)"
                strokeWidth={2.5}
                points={weeks
                  .map((w, i) => (w.ctl == null ? null : `${i * WEEK_PX + WEEK_PX / 2},${20 + barH - (w.ctl / maxCtl) * barH}`))
                  .filter(Boolean)
                  .join(' ')}
              />
            </svg>
          </div>
          <p className="text-xs text-on-surface-variant">
            Заливка — факт по видам спорта, пунктир — план, черта — цель блока, полоса — фаза, флажки — старты (A —
            крупный красный), синяя линия — фитнес.
          </p>
          {selectedWeek && (
            <p className="text-sm">
              Неделя с {selectedWeek.monday}: факт {formatTotalDuration(selectedWeek.factSeconds)}
              {Object.keys(selectedWeek.factBySport).length > 1 &&
                ` (${Object.entries(selectedWeek.factBySport)
                  .map(([s, v]) => `${sportTypeLabel(s)} ${formatTotalDuration(v)}`)
                  .join(', ')})`}
              {selectedWeek.planSeconds > 0 && ` · план ${formatTotalDuration(selectedWeek.planSeconds)}`}
              {selectedWeek.block?.targetWeeklyDurationSeconds != null &&
                ` · цель блока ${formatTotalDuration(selectedWeek.block.targetWeeklyDurationSeconds)}`}
              {selectedWeek.ctl != null && ` · фитнес ${roundHalfUp(selectedWeek.ctl)}`}
              {selectedWeek.illnessSkips > 0 && ` · пропуски по болезни: ${selectedWeek.illnessSkips}`}{' '}
              <button
                type="button"
                className="text-primary"
                onClick={() => navigate(`/diary?date=${selectedWeek.monday}`)}
              >
                В календаре
              </button>
            </p>
          )}
          {selectedWeekZones && (
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium">Интенсивность против цели блока</span>
              <ZoneTargetBars comparison={selectedWeekZones} />
            </div>
          )}

          <div className="flex items-center justify-between">
            <h2 className="text-base font-medium">Блоки</h2>
            <button
              type="button"
              className="text-sm text-primary"
              onClick={() => {
                const last = [...seasonBlocks].sort((a, b) => b.endDate.localeCompare(a.endDate))[0]
                const start = last && addDays(last.endDate, 1) >= todayDate ? addDays(last.endDate, 1) : mondayOf(todayDate)
                setEditing({ block: null, start })
              }}
            >
              Добавить блок
            </button>
          </div>
          {seasonBlocks.length === 0 && <p className="text-sm text-on-surface-variant">Блоков пока нет</p>}
          {seasonBlocks.map((b) => {
            const zoneComparison = blockZones.get(b.id)
            return (
              <div key={b.id} className="flex flex-col gap-2 rounded-lg border border-outline-variant bg-surface p-3">
                <button
                  type="button"
                  onClick={() => setEditing({ block: b, start: b.startDate })}
                  className="flex items-stretch gap-3 text-left"
                >
                  <span className="w-1.5 rounded" style={{ background: PHASE_COLORS[b.phase] ?? PHASE_COLORS.TRANSITION }} />
                  <span className="flex flex-col gap-0.5">
                    <span className="font-medium">{b.title ?? PHASE_LABELS[b.phase] ?? 'Другое'}</span>
                    <span className="text-sm text-on-surface-variant">
                      {b.startDate} — {b.endDate}
                      {b.targetWeeklyDurationSeconds != null && ` · цель ${formatTotalDuration(b.targetWeeklyDurationSeconds)} в неделю`}
                    </span>
                    <span className="text-sm">{blockSummaryText(b.phase, blockProgress(b, weeks, todayDate))}</span>
                    {overlapping.has(b.id) && <span className="text-sm text-error">Пересекается с другим блоком</span>}
                  </span>
                </button>
                {zoneComparison && <ZoneTargetBars comparison={zoneComparison} />}
              </div>
            )
          })}

          <h2 className="text-base font-medium">Шаблоны</h2>
          {(templates ?? []).length === 0 && (
            <p className="text-sm text-on-surface-variant">Сохраните неделю как шаблон в календаре — кнопка «Неделя…».</p>
          )}
          {(templates ?? []).map((t) => (
            <div key={t.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1">
                {t.title} · {t.sessions.length} трен. · {formatTotalDuration(templateVolumeSeconds(t))}
              </span>
              <button
                type="button"
                className="text-error"
                onClick={async () => {
                  await planTemplateRepository.delete(t.id)
                  await queryClient.invalidateQueries({ queryKey: ['plan-templates'] })
                }}
              >
                Удалить
              </button>
            </div>
          ))}
        </>
      )}

      {draft && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-fg/40 p-4" onClick={() => setDraft(null)}>
          <div className="flex w-full max-w-sm flex-col gap-3 rounded-lg bg-surface p-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-medium">{draft.id == null ? 'Новый сезон' : 'Сезон'}</h3>
            <input
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              className="rounded-md border border-outline bg-surface px-3 py-2"
              placeholder="Название"
            />
            <label className="flex flex-col gap-1 text-sm text-on-surface-variant">
              С
              <input
                type="date"
                value={draft.startDate}
                onChange={(e) => e.target.value && setDraft({ ...draft, startDate: e.target.value })}
                className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-on-surface-variant">
              По
              <input
                type="date"
                value={draft.endDate}
                onChange={(e) => e.target.value && setDraft({ ...draft, endDate: e.target.value })}
                className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
              />
            </label>
            <input
              value={draft.goal}
              onChange={(e) => setDraft({ ...draft, goal: e.target.value })}
              className="rounded-md border border-outline bg-surface px-3 py-2"
              placeholder="Цель, например «ЧР по спринту, топ-10»"
            />
            {draft.endDate < draft.startDate && <span className="text-sm text-error">Конец сезона раньше начала</span>}
            <div className="flex gap-2">
              <button type="button" onClick={() => setDraft(null)} className="flex-1 rounded-md border border-outline px-4 py-2 text-sm">
                Отмена
              </button>
              <button type="button" onClick={saveDraft} className="flex-1 rounded-md bg-primary px-4 py-2 text-sm text-on-primary">
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <BlockEditorDialog
          block={editing.block}
          seasonId={season?.id ?? null}
          startDate={editing.start}
          seasons={seasons ?? []}
          blocks={blocks ?? []}
          onClose={() => setEditing(null)}
          extra={
            editing.block && (
              <BlockTemplateFill block={editing.block} sessions={plan ?? []} workouts={workouts ?? []} />
            )
          }
        />
      )}
    </div>
  )
}
