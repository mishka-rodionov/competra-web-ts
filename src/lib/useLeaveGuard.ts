import { useEffect, useRef } from 'react'
import { useBlocker } from 'react-router-dom'

/**
 * Не даёт уйти со страницы с несохранёнными правками — аналог `DSUnsavedChangesGuard` в Android.
 *
 * Переход внутри приложения (стрелка «Назад», кнопка браузера, ссылка) останавливается: пока `isBlocked`,
 * страница показывает `UnsavedChangesDialog` и отвечает `leave` или `stay`. При закрытии и обновлении
 * вкладки вопрос задаёт сам браузер — свой диалог там показать нельзя.
 */
export function useLeaveGuard(hasChanges: boolean) {
  const allowedRef = useRef(false)
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasChanges && !allowedRef.current && currentLocation.pathname !== nextLocation.pathname,
  )

  useEffect(() => {
    if (!hasChanges) return
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (!allowedRef.current) e.preventDefault()
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [hasChanges])

  return {
    isBlocked: blocker.state === 'blocked',
    leave: () => blocker.proceed?.(),
    stay: () => blocker.reset?.(),
    /** Правки сохранены или удалены вместе с записью — следующий переход не останавливать. */
    allowLeave: () => {
      allowedRef.current = true
    },
  }
}
