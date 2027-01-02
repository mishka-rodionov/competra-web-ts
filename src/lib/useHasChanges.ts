import { useState } from 'react'

/** Отличаются ли поля формы от тех, что были при её открытии. Вернули прежние значения — правок нет. */
export function useHasChanges(fields: unknown): boolean {
  const current = JSON.stringify(fields)
  const [initial] = useState(current)
  return current !== initial
}
