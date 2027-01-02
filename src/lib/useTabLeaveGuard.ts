import { useEffect } from 'react'
import { useLeaveGuard } from './useLeaveGuard'

/** Связь вкладки-формы со страницей: страница не переключает вкладку, пока правки не сохранены. */
export interface TabLeave {
  /** Появились или исчезли несохранённые правки. */
  onChangesChange: (hasChanges: boolean) => void
  /** Выбрана другая вкладка, а правки не сохранены. */
  isRequested: boolean
  onLeave: () => void
  onStay: () => void
}

/** `useLeaveGuard` для вкладки: уходят со страницы или на другую вкладку — вопрос один. */
export function useTabLeaveGuard(hasChanges: boolean, tab: TabLeave) {
  const guard = useLeaveGuard(hasChanges)
  const { onChangesChange } = tab

  useEffect(() => {
    onChangesChange(hasChanges)
    return () => onChangesChange(false)
  }, [hasChanges, onChangesChange])

  return {
    isAsking: guard.isBlocked || tab.isRequested,
    leave() {
      if (guard.isBlocked) guard.leave()
      else tab.onLeave()
    },
    stay() {
      guard.stay()
      tab.onStay()
    },
  }
}
