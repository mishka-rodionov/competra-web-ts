/**
 * Поля ручных зон (этап 4е): минуты в форме ↔ секунды в API — как `ManualZonesUi.kt` на Android. Компоненты —
 * `ZonesViews.tsx`.
 */
import { ZONE_COUNT } from '../../lib/heartRate'

/** Пустые поля минут Z1..Z5. */
export const EMPTY_MANUAL_ZONE_INPUTS: string[] = Array.from({ length: ZONE_COUNT }, () => '')

/** Поля минут из сохранённых секунд; не введены — пустые поля. */
export function manualZoneInputsOf(seconds: number[] | null | undefined): string[] {
  if (!seconds || seconds.length !== ZONE_COUNT) return EMPTY_MANUAL_ZONE_INPUTS
  return seconds.map((s) => (s === 0 ? '' : String(Math.floor((s + 30) / 60))))
}

/** Секунды Z1..Z5 из полей минут; все пустые или нули — `null` (не введены). Пустое поле — 0. */
export function manualZoneSecondsOf(inputs: string[]): number[] | null {
  const minutes = inputs.map((v) => {
    const n = parseInt(v.trim(), 10)
    return Number.isFinite(n) ? n : 0
  })
  return minutes.some((m) => m !== 0) ? minutes.map((m) => m * 60) : null
}
