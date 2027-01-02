import { useState } from 'react'
import { ErrorMessage } from './ErrorMessage'

/** Вопрос при выходе с несохранёнными правками. Тексты и порядок кнопок — как в Android (`DSUnsavedChangesDialog`). */
export function UnsavedChangesDialog({
  onSaveAndLeave,
  onLeave,
  onStay,
  error,
}: {
  /**
   * Сохраняет и уходит; false — сохранить не удалось, диалог остаётся и показывает `error`.
   * Не задано — сохранять ещё нечего (незаконченный мастер), кнопки нет.
   */
  onSaveAndLeave?: () => Promise<boolean>
  onLeave: () => void
  onStay: () => void
  error?: string | null
}) {
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  async function handleSave() {
    if (!onSaveAndLeave) return
    setSaving(true)
    setFailed(false)
    const saved = await onSaveAndLeave()
    setSaving(false)
    setFailed(!saved)
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-fg/40 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="unsaved-changes-title" className="w-full max-w-sm rounded-lg bg-surface p-4">
        <h3 id="unsaved-changes-title" className="text-lg font-medium text-fg">
          Изменения не сохранены
        </h3>
        <p className="mt-2 text-sm text-on-surface-variant">
          Если выйти сейчас, всё, что вы поменяли на этом экране, будет потеряно.
        </p>
        {failed && <ErrorMessage message={error ?? 'Не удалось сохранить'} />}
        <div className="mt-4 flex flex-col gap-2">
          {onSaveAndLeave && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="min-h-12 rounded-md bg-primary px-4 py-2 text-sm font-medium text-on-primary disabled:opacity-50"
            >
              {saving ? 'Сохранение…' : 'Сохранить и выйти'}
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onLeave}
            className="min-h-12 rounded-md border border-outline px-4 py-2 text-sm text-error disabled:opacity-50"
          >
            Выйти без сохранения
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onStay}
            className="min-h-12 rounded-md border border-outline px-4 py-2 text-sm text-fg disabled:opacity-50"
          >
            Остаться
          </button>
        </div>
      </div>
    </div>
  )
}
