import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { seasonRepository } from '../../api/seasonRepository'
import { UnsavedChangesDialog } from '../../components/UnsavedChangesDialog'
import { analytics } from '../../lib/analytics/analytics'
import { AnalyticsEvents } from '../../lib/analytics/events'
import { BLOCK_WEEKS, PHASES, blockEnd, blockWeeksCount, mondayOf, overlaps } from '../../lib/seasonPlan'
import { useLeaveGuard } from '../../lib/useLeaveGuard'
import type { Season, TrainingBlock } from '../../types/season'
import { PHASE_LABELS, ZONE_PRESETS, zonePresetOf } from './seasonFormat'

/**
 * Редактор блока плана (этап 3а): фаза, недели (с — по, целые недели), название, цель объёма недели,
 * распределение по зонам, заметки. Пересечение с другими блоками — предупреждение, не запрет.
 */
export function BlockEditorDialog({
  block,
  seasonId,
  startDate,
  seasons,
  blocks,
  onClose,
  extra,
}: {
  block: TrainingBlock | null
  seasonId: number | null
  startDate: string
  seasons: Season[]
  blocks: TrainingBlock[]
  onClose: () => void
  /** Дополнительные действия сохранённого блока (заполнение из шаблона, этап 3д). */
  extra?: React.ReactNode
}) {
  const queryClient = useQueryClient()
  const [phase, setPhase] = useState(block?.phase ?? 'BASE')
  const [start, setStart] = useState(block?.startDate ?? mondayOf(startDate))
  const [weeks, setWeeks] = useState(block ? blockWeeksCount(block) : 4)
  const [season, setSeason] = useState<number | null>(block ? block.seasonId : seasonId)
  const [title, setTitle] = useState(block?.title ?? '')
  const [hours, setHours] = useState(
    block?.targetWeeklyDurationSeconds != null ? String(Math.round((block.targetWeeklyDurationSeconds / 3600) * 10) / 10) : '',
  )
  const [preset, setPreset] = useState(zonePresetOf(block?.targetZoneShare ?? null))
  const [zones, setZones] = useState<string[]>((block?.targetZoneShare ?? [0, 0, 0, 0, 0]).map(String))
  const [notes, setNotes] = useState(block?.notes ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // Доли зон — правка, только когда они свои: у готового распределения их задаёт оно само.
  const fields = JSON.stringify([phase, start, weeks, season, title, hours, preset, preset === 'CUSTOM' ? zones : null, notes])
  const [initialFields] = useState(fields)
  const hasChanges = fields !== initialFields
  const guard = useLeaveGuard(hasChanges)
  const [closeRequested, setCloseRequested] = useState(false)

  useEffect(() => {
    analytics.trackScreen('diary_block_editor', window.location.href, window.location.href)
  }, [])

  const end = blockEnd(start, weeks)
  const conflicts = blocks.filter((b) => b.id !== block?.id && overlaps({ startDate: start, endDate: end }, b))

  /** true — сохранено. Закрывает диалог вызывающий. */
  async function save(): Promise<boolean> {
    const h = hours.trim() ? Number(hours.replace(',', '.')) : null
    if (h != null && !(h > 0 && h <= 168)) {
      setError('Цель недели — от 0,1 до 168 ч')
      return false
    }
    let share: number[] | null = ZONE_PRESETS.find(([id]) => id === preset)?.[2] ?? null
    if (preset === 'CUSTOM') {
      share = zones.map((z) => Number(z))
      if (share.some((v) => !Number.isInteger(v) || v < 0 || v > 100) || share.reduce((a, b) => a + b, 0) !== 100) {
        setError('Доли Z1–Z5 — целые проценты, в сумме 100')
        return false
      }
    }
    setSaving(true)
    const result = await seasonRepository.saveBlock({
      trainingBlockId: block?.id ?? null,
      seasonId: season,
      startDate: start,
      endDate: end,
      phase,
      title: title.trim() || null,
      targetWeeklyDurationSeconds: h != null ? Math.round(h * 3600) : null,
      targetZoneShare: share,
      notes: notes.trim() || null,
    })
    setSaving(false)
    if (result.kind === 'error') {
      setError(result.message)
      return false
    }
    analytics.trackEvent(AnalyticsEvents.diaryBlockSaved(phase, weeks, h != null, share != null, block == null))
    await queryClient.invalidateQueries({ queryKey: ['training-blocks'] })
    return true
  }

  /** «Отмена» и нажатие мимо диалога: с правками сначала спрашивают. */
  function requestClose() {
    if (hasChanges) setCloseRequested(true)
    else onClose()
  }

  /** Выход после вопроса: уйти со страницы, если уходили с неё, иначе просто закрыть диалог. */
  function leave() {
    if (guard.isBlocked) guard.leave()
    else onClose()
  }

  async function remove() {
    if (!block) return
    await seasonRepository.deleteBlock(block.id)
    await queryClient.invalidateQueries({ queryKey: ['training-blocks'] })
    onClose()
  }

  function shorten() {
    const next = conflicts.filter((b) => b.startDate >= start).sort((a, b) => a.startDate.localeCompare(b.startDate))[0]
    if (!next) return
    setWeeks(Math.max(1, Math.round((Date.parse(next.startDate) - Date.parse(start)) / (7 * 86_400_000))))
  }

  async function shiftNext() {
    let cursor = blockEnd(start, weeks)
    for (const b of conflicts.filter((c) => c.startDate >= start).sort((a, c) => a.startDate.localeCompare(c.startDate))) {
      const nextStart = mondayOf(new Date(Date.parse(cursor) + 86_400_000).toISOString().slice(0, 10))
      const len = blockWeeksCount(b)
      await seasonRepository.saveBlock({
        trainingBlockId: b.id,
        seasonId: b.seasonId,
        startDate: nextStart,
        endDate: blockEnd(nextStart, len),
        phase: b.phase,
        title: b.title,
        targetWeeklyDurationSeconds: b.targetWeeklyDurationSeconds,
        targetZoneShare: b.targetZoneShare,
        notes: b.notes,
      })
      cursor = blockEnd(nextStart, len)
    }
    await queryClient.invalidateQueries({ queryKey: ['training-blocks'] })
  }

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm ${active ? 'border-primary bg-primary text-on-primary' : 'border-outline text-fg'}`

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-fg/40 p-4" onClick={requestClose}>
      <div
        className="flex max-h-full w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-lg bg-surface p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-lg font-medium text-fg">{block ? 'Блок плана' : 'Новый блок'}</h3>
        <span className="text-sm text-on-surface-variant">Фаза</span>
        <div className="flex flex-wrap gap-1.5">
          {PHASES.map((p) => (
            <button key={p} type="button" className={chip(phase === p)} onClick={() => setPhase(p)}>
              {PHASE_LABELS[p]}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-sm text-on-surface-variant">
          С недели
          <input
            type="date"
            value={start}
            onChange={(e) => e.target.value && setStart(mondayOf(e.target.value))}
            className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {BLOCK_WEEKS.map((w) => (
            <button key={w} type="button" className={chip(weeks === w)} onClick={() => setWeeks(w)}>
              {w}
            </button>
          ))}
        </div>
        <span className="text-sm text-on-surface-variant">
          {start} — {end} · {weeks} нед.
        </span>
        {conflicts.length > 0 && (
          <div className="flex flex-col gap-1 text-sm text-error">
            Пересекается с блоком «{conflicts[0].title ?? PHASE_LABELS[conflicts[0].phase]}»
            <div className="flex gap-3">
              <button type="button" className="text-primary" onClick={shiftNext}>
                Сдвинуть следующий блок
              </button>
              <button type="button" className="text-primary" onClick={shorten}>
                Укоротить
              </button>
            </div>
          </div>
        )}
        {seasons.length > 0 && (
          <label className="flex flex-col gap-1 text-sm text-on-surface-variant">
            Сезон
            <select
              value={season ?? 0}
              onChange={(e) => setSeason(Number(e.target.value) || null)}
              className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
            >
              <option value={0}>Вне сезона</option>
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <input
          placeholder="Название, например «Объём перед сборами»"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
        />
        <input
          placeholder="Целевой объём недели, ч"
          value={hours}
          onChange={(e) => setHours(e.target.value.replace(/[^\d.,]/g, ''))}
          className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
        />
        <span className="text-sm text-on-surface-variant">Распределение по зонам</span>
        <div className="flex flex-wrap gap-1.5">
          {ZONE_PRESETS.map(([id, label, shares]) => (
            <button
              key={id}
              type="button"
              className={chip(preset === id)}
              onClick={() => {
                setPreset(id)
                if (shares) setZones(shares.map(String))
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {preset !== 'NONE' && (
          <div className="flex gap-1">
            {zones.map((z, i) => (
              <label key={i} className="flex flex-1 flex-col text-xs text-on-surface-variant">
                Z{i + 1}, %
                <input
                  value={z}
                  readOnly={preset !== 'CUSTOM'}
                  onChange={(e) => setZones(zones.map((v, j) => (j === i ? e.target.value.replace(/\D/g, '') : v)))}
                  className="rounded-md border border-outline bg-surface px-2 py-1 text-fg"
                />
              </label>
            ))}
          </div>
        )}
        <textarea
          placeholder="Заметки"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
        />
        {error && <span className="text-sm text-error">{error}</span>}
        {extra}
        <div className="flex gap-2">
          {block && (
            <button type="button" onClick={remove} className="rounded-md border border-outline px-4 py-2 text-sm text-error">
              Удалить
            </button>
          )}
          <button type="button" onClick={requestClose} className="flex-1 rounded-md border border-outline px-4 py-2 text-sm text-fg">
            Отмена
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              if (await save()) onClose()
            }}
            className="flex-1 rounded-md bg-primary px-4 py-2 text-sm text-on-primary disabled:opacity-50"
          >
            Сохранить
          </button>
        </div>
      </div>
      {(closeRequested || guard.isBlocked) && (
        // Диалог лежит внутри подложки: без остановки всплытия нажатие в нём снова просило бы закрыть редактор.
        <div onClick={(e) => e.stopPropagation()}>
          <UnsavedChangesDialog
            onSaveAndLeave={async () => {
              const saved = await save()
              if (saved) leave()
              return saved
            }}
            onLeave={leave}
            onStay={() => {
              setCloseRequested(false)
              guard.stay()
            }}
            error={error}
          />
        </div>
      )}
    </div>
  )
}
