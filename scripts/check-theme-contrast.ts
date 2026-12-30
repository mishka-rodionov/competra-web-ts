/**
 * Контраст палитры `src/index.css` в светлой и тёмной теме: текст ≥ 4,5:1, линии и метки графиков ≥ 3:1.
 * То же проверяет `ThemeContrastTest` в competra-android. Запуск: `pnpm check:theme-contrast`.
 */
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
const [lightCss, darkCss] = css.split('@media (prefers-color-scheme: dark)')

function variables(text: string): Record<string, string> {
  return Object.fromEntries([...text.matchAll(/--les-([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]]))
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

const TEXT = 4.5
const GRAPHICS = 3
const SCREEN = ['surface', 'bg']
/** Текст → фоны, на которых он встречается. */
const TEXT_PAIRS: Record<string, string[]> = {
  fg: [...SCREEN, 'surface-variant'],
  'on-surface-variant': [...SCREEN, 'surface-variant'],
  primary: [...SCREEN, 'surface-variant'],
  secondary: SCREEN,
  tertiary: SCREEN,
  error: SCREEN,
  warning: SCREEN,
  'finished-status': SCREEN,
  'on-primary': ['primary'],
  'on-secondary': ['secondary'],
  'on-error': ['error'],
  'on-primary-container': ['primary-container'],
  'on-secondary-container': ['secondary-container'],
  'on-medal': ['medal-gold', 'medal-silver', 'medal-bronze'],
}

const light = variables(lightCss)
const dark = variables(darkCss)
const problems: string[] = []
let checked = 0

const chartNames = Object.keys(light).filter((name) => name.startsWith('chart-'))
if (chartNames.length === 0) problems.push('не найдены цвета графиков --les-chart-*')
for (const name of Object.keys(light)) if (!(name in dark)) problems.push(`в тёмной теме нет --les-${name}`)

for (const [theme, colors] of [['светлая', light], ['тёмная', dark]] as const) {
  const check = (fg: string, bg: string, min: number) => {
    checked++
    if (!colors[fg] || !colors[bg]) return void problems.push(`${theme}: нет --les-${fg} или --les-${bg}`)
    const ratio = contrast(colors[fg], colors[bg])
    if (ratio < min) problems.push(`${theme}: ${fg} на ${bg} — ${ratio.toFixed(2)}, нужно ${min}`)
  }
  for (const [fg, bgs] of Object.entries(TEXT_PAIRS)) for (const bg of bgs) check(fg, bg, TEXT)
  for (const name of chartNames) for (const bg of SCREEN) check(name, bg, GRAPHICS)
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`Контраст: проверено пар — ${checked}`)
