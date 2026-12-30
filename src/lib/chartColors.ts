/**
 * Цвета графиков для canvas. Chart.js не понимает `var(--…)`, поэтому цвет темы нужно прочитать из CSS; в обычной
 * разметке и SVG переменные `--les-chart-*` используются напрямую.
 */
import { Chart } from 'chart.js'
import { useSyncExternalStore } from 'react'

/** Возвращает готовый цвет по записи `var(--les-…)`. */
export type ColorResolver = (cssVar: string) => string

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)')

function subscribe(onChange: () => void) {
  darkQuery.addEventListener('change', onChange)
  return () => darkQuery.removeEventListener('change', onChange)
}

function createResolver(): ColorResolver {
  const styles = getComputedStyle(document.documentElement)
  const cache = new Map<string, string>()
  const resolve: ColorResolver = (cssVar) => {
    let color = cache.get(cssVar)
    if (color == null) {
      color = styles.getPropertyValue(cssVar.replace(/^var\((.*)\)$/, '$1')).trim()
      cache.set(cssVar, color)
    }
    return color
  }
  // Подписи осей, легенда и сетка: стандартные серые Chart.js в тёмной теме не читаются.
  Chart.defaults.color = resolve('var(--les-on-surface-variant)')
  Chart.defaults.borderColor = resolve('var(--les-outline-variant)')
  return resolve
}

let resolver: ColorResolver | null = null
let resolverIsDark = false

function currentResolver(): ColorResolver {
  if (resolver == null || resolverIsDark !== darkQuery.matches) {
    resolverIsDark = darkQuery.matches
    resolver = createResolver()
  }
  return resolver
}

/** Чтение цветов текущей темы; при смене темы функция новая — указывай её в зависимостях `useMemo`. */
export function useChartColors(): ColorResolver {
  return useSyncExternalStore(subscribe, currentResolver)
}

/** Цвет с прозрачностью 0..1; `color` — HEX из трёх или шести цифр. */
export function withAlpha(color: string, alpha: number): string {
  const hex = color.slice(1)
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
  return `#${full}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`
}
