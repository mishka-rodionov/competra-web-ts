import { useState, type ReactNode } from 'react'
import { useLeaveGuard } from '../lib/useLeaveGuard'
import { ErrorMessage } from './ErrorMessage'
import { UnsavedChangesDialog } from './UnsavedChangesDialog'

/**
 * Проверяет поля и сохраняет. Успех — функция, которая закроет диалог; null — сохранить не удалось,
 * причина в `error`. Пока она не закончит (обновляет список), кнопки недоступны. Закрытие отдельно от сохранения: «Сохранить и выйти» при уходе со страницы
 * сначала продолжает переход, а уже потом закрывает диалог.
 */
type CloseForm = () => void | Promise<void>
type SaveForm = () => Promise<CloseForm | null> | CloseForm | null

interface FormDialogProps {
  title: string
  /** Есть несохранённые правки (`useHasChanges`): закрытие и уход со страницы сначала спрашивают. */
  hasChanges: boolean
  onSave: SaveForm
  onClose: () => void
  error?: string | null
  /** Причина для диалога «Изменения не сохранены», если в форме она показана у самого поля. */
  fieldError?: string | null
  saving?: boolean
  canSave?: boolean
  saveLabel?: string
  savingLabel?: string
  /** false — уход со страницы останавливает сама страница (мастер): роутер слушает только один запрет. */
  guardsNavigation?: boolean
  /** false — нажатие мимо диалога его не закрывает. */
  closesOnBackdrop?: boolean
  widthClassName?: string
  children: ReactNode
}

/** Диалог с формой: заголовок, поля, ошибка, «Отмена» и «Сохранить». Несохранённые правки молча не теряет. */
export function FormDialog({
  title,
  hasChanges,
  onSave,
  onClose,
  error = null,
  fieldError = null,
  saving = false,
  canSave = true,
  saveLabel = 'Сохранить',
  savingLabel = 'Сохранение…',
  guardsNavigation = true,
  closesOnBackdrop = true,
  widthClassName = 'max-w-sm',
  children,
}: FormDialogProps) {
  const [closeRequested, setCloseRequested] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const isBusy = saving || submitting
  const unsavedError = error ?? fieldError

  function requestClose() {
    if (isBusy) return
    if (hasChanges) setCloseRequested(true)
    else onClose()
  }

  async function saveAndClose(): Promise<boolean> {
    setSubmitting(true)
    const close = await onSave()
    await close?.()
    setSubmitting(false)
    return close != null
  }

  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center bg-fg/40 p-4"
      onClick={closesOnBackdrop ? requestClose : undefined}
    >
      <div
        className={`flex max-h-full w-full flex-col gap-3 overflow-y-auto rounded-lg bg-surface p-4 ${widthClassName}`}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-lg font-medium text-fg">{title}</h3>
        {children}
        {error && <ErrorMessage message={error} />}
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={requestClose}
            disabled={isBusy}
            className="flex-1 rounded-md border border-outline px-4 py-2 text-sm text-fg disabled:opacity-50"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={saveAndClose}
            disabled={isBusy || !canSave}
            className="flex-1 rounded-md bg-primary px-4 py-2 text-sm text-on-primary disabled:opacity-50"
          >
            {isBusy ? savingLabel : saveLabel}
          </button>
        </div>
      </div>

      {/* Вопрос лежит внутри подложки: без остановки всплытия нажатие в нём снова просило бы закрыть форму. */}
      <div onClick={(e) => e.stopPropagation()}>
        {closeRequested && (
          <UnsavedChangesDialog
            onSaveAndLeave={saveAndClose}
            onLeave={onClose}
            onStay={() => setCloseRequested(false)}
            error={unsavedError}
          />
        )}
        {guardsNavigation && <NavigationGuard hasChanges={hasChanges} onSave={onSave} error={unsavedError} />}
      </div>
    </div>
  )
}

/** Уход со страницы при открытой форме. Отдельный компонент, чтобы в мастере его не было вовсе. */
function NavigationGuard({ hasChanges, onSave, error }: { hasChanges: boolean; onSave: SaveForm; error: string | null }) {
  const guard = useLeaveGuard(hasChanges)
  if (!guard.isBlocked) return null
  return (
    <UnsavedChangesDialog
      onSaveAndLeave={async () => {
        const close = await onSave()
        if (!close) return false
        guard.leave()
        close()
        return true
      }}
      onLeave={guard.leave}
      onStay={guard.stay}
      error={error}
    />
  )
}
