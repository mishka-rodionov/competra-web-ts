/**
 * Сверка TypeScript-порта разбора азимута (`src/lib/azimuth.ts`) с Android на общих тестовых примерах.
 * Примеры генерирует Kotlin (`AzimuthFixturesTest` в competra-android, копия файла —
 * `domain/src/test/resources/azimuth/fixtures.json`); запуск: `pnpm check:azimuth`.
 */
import { readFileSync } from 'node:fs'
import { TrackCodec } from '../src/lib/trackCodec.ts'
import { azimuthSummary, deviationColoring, legProfiles, smoothTrack, type AzimuthLegResult, type CoursePoint } from '../src/lib/azimuth.ts'

interface FixtureCase {
  name: string
  startedAtMs: number
  corridorHalfWidthMeters: number
  points: CoursePoint[]
  legs: AzimuthLegResult[]
  trackEncoded: string
  expected: {
    smoothed: [number, number][]
    profiles: { legIndex: number; lengthMeters: number; points: { trackIndex: number; s: number; d: number; isSearch: boolean }[] }[]
    coloring: { level: string; count: number }[]
    summary: Record<string, number | boolean | null>
  }
}

const fixtures = JSON.parse(readFileSync(new URL('./azimuth-fixtures.json', import.meta.url), 'utf8')) as { cases: FixtureCase[] }
const failures: string[] = []

function close(name: string, what: string, expected: number | null, actual: number | null, tolerance: number) {
  if (expected == null || actual == null) {
    if (expected !== actual) failures.push(`${name}: ${what} ожидалось ${expected}, получено ${actual}`)
    return
  }
  if (Math.abs(expected - actual) > tolerance) failures.push(`${name}: ${what} ожидалось ${expected}, получено ${actual}`)
}

for (const c of fixtures.cases) {
  const track = TrackCodec.decode(c.startedAtMs, c.trackEncoded)
  const smoothed = smoothTrack(track)
  const profiles = legProfiles(c.points, c.legs, smoothed, c.startedAtMs)
  const coloring = deviationColoring(smoothed, profiles, c.corridorHalfWidthMeters)
  const summary = azimuthSummary(c.legs)

  close(c.name, 'число точек трека', c.expected.smoothed.length, smoothed.length, 0)
  c.expected.smoothed.forEach(([lat, lon], i) => {
    close(c.name, `широта точки ${i}`, lat, smoothed[i]?.lat ?? null, 1e-9)
    close(c.name, `долгота точки ${i}`, lon, smoothed[i]?.lon ?? null, 1e-9)
  })
  close(c.name, 'число профилей', c.expected.profiles.length, profiles.length, 0)
  c.expected.profiles.forEach((e, i) => {
    const a = profiles[i]
    close(c.name, `перегон ${i}`, e.legIndex, a?.legIndex ?? null, 0)
    close(c.name, `длина перегона ${i}`, e.lengthMeters, a?.lengthMeters ?? null, 1e-6)
    close(c.name, `точек профиля ${i}`, e.points.length, a?.points.length ?? null, 0)
    e.points.forEach((ep, j) => {
      const ap = a?.points[j]
      close(c.name, `профиль ${i}/${j} индекс`, ep.trackIndex, ap?.trackIndex ?? null, 0)
      close(c.name, `профиль ${i}/${j} s`, ep.s, ap?.progressMeters ?? null, 1e-6)
      close(c.name, `профиль ${i}/${j} d`, ep.d, ap?.deviationMeters ?? null, 1e-6)
      if (ep.isSearch !== ap?.isSearch) failures.push(`${c.name}: профиль ${i}/${j} поиск КП`)
    })
  })
  const actualColoring = coloring.map((it) => `${it.level}:${it.points.length}`).join(' ')
  const expectedColoring = c.expected.coloring.map((it) => `${it.level}:${it.count}`).join(' ')
  if (actualColoring !== expectedColoring) failures.push(`${c.name}: раскраска\n  ожидалось ${expectedColoring}\n  получено  ${actualColoring}`)
  for (const [key, expected] of Object.entries(c.expected.summary)) {
    const actual = summary[key as keyof typeof summary]
    if (typeof expected === 'boolean') {
      if (expected !== actual) failures.push(`${c.name}: итоги ${key}`)
    } else {
      close(c.name, `итоги ${key}`, expected, actual as number | null, 1e-9)
    }
  }
}

if (failures.length > 0) {
  console.error(`Разбор азимута расходится с Android (${failures.length}):\n${failures.slice(0, 30).join('\n')}`)
  process.exit(1)
}
console.log(`Разбор азимута совпадает с Android: ${fixtures.cases.length} примера`)
