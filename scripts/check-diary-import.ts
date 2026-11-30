/**
 * Сверка TypeScript-порта правила дублей импорта (`src/lib/workoutImport.ts`) с Android на общих примерах:
 * `scripts/diary-import-duplicate-fixtures.json` — копия `domain/src/test/resources/import/duplicate-fixtures.json`
 * в competra-android (`WorkoutImportMergeTest`). Плюс замена дубля у тренировки-старта — тот же пример, что в Android.
 * Запуск: `pnpm check:diary-import`.
 */
import { readFileSync } from 'node:fs'
import { findDuplicate, replaceRequest, type DuplicateCandidate } from '../src/lib/workoutImport.ts'
import type { WorkoutDraft } from '../src/types/workoutImport.ts'

interface Case {
  name: string
  existing: DuplicateCandidate[]
  imported: { sportType: string; startedAt: number; durationSeconds: number; elapsedSeconds: number }
  duplicateId: number | null
}

const fixtures = JSON.parse(readFileSync(new URL('./diary-import-duplicate-fixtures.json', import.meta.url), 'utf8')) as {
  cases: Case[]
}
let failed = 0
function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a !== e) {
    failed++
    console.error(`✗ ${name}: ожидалось ${e}, получено ${a}`)
  }
}

for (const c of fixtures.cases) {
  const found = findDuplicate(c.imported, c.imported.sportType, c.existing)
  check(c.name, found?.id ?? null, c.duplicateId)
}

// Замена у тренировки-старта: время и дистанция — от результатов, трек и пульс сдвинуты к старту по чипу.
const start = 1_781_416_800_000
const raceStart = start + 8 * 60_000
const draft: WorkoutDraft = {
  format: 'FIT',
  sourceApp: 'garmin',
  sportType: 'RUNNING',
  sportName: 'running',
  startedAt: start,
  durationSeconds: 3300,
  elapsedSeconds: 3300,
  distanceMeters: 3000,
  elevationGainMeters: 25,
  trackEncoded: '6000000:3000000:0;6000100:3000000:10',
  trackPointsCount: 2,
  heartRateEncoded: '0:120;10:130',
  avgHeartRate: 125,
  maxHeartRate: 130,
  avgCadence: 86,
  laps: [
    { lapIndex: 0, startOffsetSeconds: 0, endOffsetSeconds: 500, isManual: true },
    { lapIndex: 1, startOffsetSeconds: 500, endOffsetSeconds: 1000 },
  ],
  isThinned: false,
}
const race = replaceRequest(
  draft,
  {
    id: 8,
    sportType: 'ORIENTEERING',
    status: 'COMPLETED',
    startedAt: raceStart,
    durationSeconds: 2535,
    source: 'COMPETITION',
    scheduledDate: null,
    distanceMeters: 5200,
    elevationGainMeters: 120,
    notes: '3 место из 27 · 42:15',
    trackEncoded: null,
    workoutType: 'RACE',
    runDetails: null,
    bikeDetails: null,
    skiDetails: null,
  },
  8,
  null,
  null,
)
check('старт: начало', race.startedAt, raceStart)
check('старт: длительность', race.durationSeconds, 2535)
check('старт: дистанция', race.distanceMeters, 5200)
check('старт: набор', race.elevationGainMeters, 120)
check('старт: источник не меняется', race.source, null)
check('старт: пульс сдвинут', race.heartRateEncoded, '-480:120;-470:130')
check('старт: трек сдвинут', race.trackEncoded, '6000000:3000000:-480;6000100:3000000:-470')
check('старт: круги сдвинуты', race.laps?.map((l) => l.startOffsetSeconds), [-480, 20])
check('старт: RPE', race.rpe, 8)

if (failed > 0) {
  console.error(`Импорт: ${failed} расхождений`)
  process.exit(1)
}
console.log(`Импорт: ${fixtures.cases.length} примеров дублей и замена старта совпадают с Android`)
