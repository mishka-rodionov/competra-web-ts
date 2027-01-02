import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { runRepository } from '../../api/runRepository'
import { ErrorMessage } from '../../components/ErrorMessage'
import { Loading } from '../../components/Loading'
import { UnsavedChangesDialog } from '../../components/UnsavedChangesDialog'
import { distanceIdFor, orderedRuns, sameRuns } from '../../lib/runTotals'
import { useLeaveGuard } from '../../lib/useLeaveGuard'
import type { CompetitionRun, CompetitionRuns } from '../../types/runs'
import { useDistances, useResults } from '../competition-detail/hooks'
import { useGroups, useRuns } from './hooks'

const NOT_RUNNING = ''

/**
 * Вкладка «Заходы» (лабиринт, docs/specs/labyrinth.md): заходы — название, «зачётный», порядок — и сетка
 * «группа × заход → дистанция» с быстрым заполнением «одна дистанция на все группы». Аналог Android —
 * `CompetitionRunsScreen`. Сохраняется целиком: удалённые заходы сервер помечает удалёнными.
 */
export function RunsTab({
  competitionId,
  competitionStatus,
  onChangesChange,
  isTabLeaveRequested,
  onTabLeave,
  onTabStay,
}: {
  competitionId: string
  competitionStatus: string
  /** Появились или исчезли несохранённые правки: страница не переключает вкладку, пока они есть. */
  onChangesChange: (hasChanges: boolean) => void
  /** Организатор выбрал другую вкладку, а правки не сохранены. */
  isTabLeaveRequested: boolean
  onTabLeave: () => void
  onTabStay: () => void
}) {
  const queryClient = useQueryClient()
  const { data: saved, isLoading, isError, error } = useRuns(competitionId)
  const { data: groups } = useGroups(competitionId)
  const { data: distances } = useDistances(competitionId)
  const { data: results } = useResults(competitionId, competitionStatus)
  const [draft, setDraft] = useState<CompetitionRuns | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const hasChanges = draft != null && saved != null && !sameRuns(draft, saved)
  const guard = useLeaveGuard(hasChanges)

  useEffect(() => {
    onChangesChange(hasChanges)
    return () => onChangesChange(false)
  }, [hasChanges, onChangesChange])

  if (isLoading) return <Loading />
  if (isError || !saved) return <ErrorMessage message={(error as Error | null)?.message ?? 'Не удалось загрузить заходы'} />

  const runs: CompetitionRuns = draft ?? { runs: orderedRuns(saved), groupDistances: saved.groupDistances }
  const runIdsWithResults = new Set((results ?? []).map((r) => r.runId).filter((id): id is string => id != null))
  const groupList = groups ?? []
  const distanceOptions = (distances ?? []).map((d, i) => [d.id, d.name ?? `Дистанция ${i + 1}`] as [number, string])

  function edit(next: CompetitionRuns) {
    setDraft(next)
    setMessage(null)
  }

  function renumber(list: CompetitionRun[]): CompetitionRun[] {
    return list.map((r, i) => ({ ...r, orderIndex: i + 1 }))
  }

  function addRun() {
    const index = runs.runs.length + 1
    const run: CompetitionRun = { id: crypto.randomUUID(), orderIndex: index, title: `Заход ${index}`, counted: true }
    // Новый заход наследует дистанции последнего — организатор поправит быстрым заполнением.
    const last = runs.runs[runs.runs.length - 1]
    const inherited = last ? runs.groupDistances.filter((c) => c.runId === last.id).map((c) => ({ ...c, runId: run.id })) : []
    edit({ runs: [...runs.runs, run], groupDistances: [...runs.groupDistances, ...inherited] })
  }

  function removeRun(runId: string) {
    if (runIdsWithResults.has(runId)) {
      setMessage('У захода есть результаты — удалить его нельзя')
      return
    }
    edit({
      runs: renumber(runs.runs.filter((r) => r.id !== runId)),
      groupDistances: runs.groupDistances.filter((c) => c.runId !== runId),
    })
  }

  function updateRun(runId: string, patch: Partial<CompetitionRun>) {
    edit({ ...runs, runs: runs.runs.map((r) => (r.id === runId ? { ...r, ...patch } : r)) })
  }

  function moveRun(index: number, delta: number) {
    const target = index + delta
    if (target < 0 || target >= runs.runs.length) return
    const list = [...runs.runs]
    ;[list[index], list[target]] = [list[target], list[index]]
    edit({ ...runs, runs: renumber(list) })
  }

  function setCell(runId: string, groupId: number, distanceId: number | null) {
    const rest = runs.groupDistances.filter((c) => !(c.runId === runId && c.groupId === groupId))
    edit({ ...runs, groupDistances: distanceId == null ? rest : [...rest, { runId, groupId, distanceId }] })
  }

  function fillRun(runId: string, distanceId: number | null) {
    const rest = runs.groupDistances.filter((c) => c.runId !== runId)
    const cells = distanceId == null ? [] : groupList.map((g) => ({ runId, groupId: g.groupId, distanceId }))
    edit({ ...runs, groupDistances: [...rest, ...cells] })
  }

  /** true — сохранено. */
  async function save(): Promise<boolean> {
    if (runs.runs.length === 0) {
      setMessage('Добавьте хотя бы один заход')
      return false
    }
    setSaving(true)
    setSaveError(null)
    const request = {
      competitionId,
      runs: renumber(runs.runs).map((r, i) => ({ ...r, title: r.title.trim() || `Заход ${i + 1}` })),
      groupDistances: runs.groupDistances,
    }
    const result = await runRepository.saveRuns(request)
    setSaving(false)
    if (result.kind === 'error') {
      setSaveError(result.message)
      return false
    }
    setDraft(null)
    setMessage('Заходы сохранены')
    await queryClient.invalidateQueries({ queryKey: ['runs', competitionId] })
    await queryClient.invalidateQueries({ queryKey: ['results', competitionId] })
    return true
  }

  /** Уходят со страницы или на другую вкладку — диалог один. */
  function leave() {
    if (guard.isBlocked) guard.leave()
    else onTabLeave()
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <h2 className="text-base font-medium text-fg">Заходы</h2>
      <p className="text-sm text-on-surface-variant">
        Каждый участник бежит каждый заход своей группы. Итог — сумма времени (со штрафами) зачётных заходов. Для каждого
        захода выберите дистанцию групп или одну на всех.
      </p>
      {distanceOptions.length === 0 && (
        <p className="text-sm text-error">Дистанций пока нет — добавьте их на вкладке «Дистанции».</p>
      )}
      {runs.runs.map((run, index) => (
        <div key={run.id} className="flex flex-col gap-2 rounded-lg border border-outline-variant bg-surface p-3">
          <input
            value={run.title}
            maxLength={60}
            onChange={(e) => updateRun(run.id, { title: e.target.value })}
            className="rounded-md border border-outline bg-bg px-3 py-2 text-fg"
            aria-label="Название захода"
          />
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-1 text-fg">
              <input type="checkbox" checked={run.counted} onChange={(e) => updateRun(run.id, { counted: e.target.checked })} />
              Зачётный
            </label>
            <button type="button" disabled={index === 0} onClick={() => moveRun(index, -1)} className="text-primary disabled:opacity-40">
              ↑ Выше
            </button>
            <button
              type="button"
              disabled={index === runs.runs.length - 1}
              onClick={() => moveRun(index, 1)}
              className="text-primary disabled:opacity-40"
            >
              ↓ Ниже
            </button>
            <button
              type="button"
              disabled={runIdsWithResults.has(run.id)}
              onClick={() => removeRun(run.id)}
              className="text-error disabled:opacity-40"
            >
              Удалить
            </button>
          </div>
          {!run.counted && <span className="text-xs text-on-surface-variant">Незачётный заход (разминка) — в итог не входит</span>}
          {distanceOptions.length > 0 && (
            <>
              <label className="flex items-center justify-between gap-2 text-sm">
                <span className="text-on-surface-variant">Одна дистанция на все группы</span>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value === '') return
                    fillRun(run.id, e.target.value === 'clear' ? null : Number(e.target.value))
                  }}
                  className="rounded-md border border-outline bg-bg px-2 py-1 text-fg"
                >
                  <option value="">Выбрать…</option>
                  <option value="clear">Очистить заход</option>
                  {distanceOptions.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-col gap-1 border-t border-outline-variant pt-2">
                {groupList.map((g) => (
                  <label key={g.groupId} className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-fg">{g.title}</span>
                    <select
                      value={distanceIdFor(runs, run.id, g.groupId) ?? NOT_RUNNING}
                      onChange={(e) => setCell(run.id, g.groupId, e.target.value === NOT_RUNNING ? null : Number(e.target.value))}
                      className="rounded-md border border-outline bg-bg px-2 py-1 text-fg"
                    >
                      <option value={NOT_RUNNING}>Не бежит</option>
                      {distanceOptions.map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </>
          )}
        </div>
      ))}
      <button type="button" onClick={addRun} className="rounded-md border border-outline px-4 py-2 text-sm text-fg">
        + Добавить заход
      </button>
      {message && <p className="text-sm text-on-surface-variant">{message}</p>}
      {saveError && <ErrorMessage message={saveError} />}
      <button
        type="button"
        disabled={saving || draft == null}
        onClick={save}
        className="rounded-md bg-primary px-4 py-2 text-sm text-on-primary disabled:opacity-50"
      >
        {saving ? 'Сохранение…' : 'Сохранить заходы'}
      </button>
      {(guard.isBlocked || isTabLeaveRequested) && (
        <UnsavedChangesDialog
          onSaveAndLeave={async () => {
            const isSaved = await save()
            if (isSaved) leave()
            return isSaved
          }}
          onLeave={leave}
          onStay={() => {
            guard.stay()
            onTabStay()
          }}
          error={runs.runs.length === 0 ? 'Добавьте хотя бы один заход' : saveError}
        />
      )}
    </div>
  )
}
