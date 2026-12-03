/**
 * Импорт тренировки из файла (этап 4а) — порт `domain/diary/fileimport/WorkoutImportMerge.kt` из competra-android:
 * дубли и запрос на сохранение из черновика сервера (новая тренировка или замена трека и пульса у дубля).
 * Общие примеры дублей — `scripts/diary-import-duplicate-fixtures.json` (копия
 * `domain/src/test/resources/import/duplicate-fixtures.json`), проверка — `pnpm check:diary-import`.
 */
import type { WorkoutLap, WorkoutRequest } from '../types/workout.ts'
import type { WorkoutDraft } from '../types/workoutImport.ts'

/** Дубль: начало в пределах ±3 минут. */
export const DUPLICATE_START_TOLERANCE_MS = 3 * 60_000
/** Дубль: длительность в пределах ±10 %. */
export const DUPLICATE_DURATION_TOLERANCE = 0.1
/** Дубль тренировки-старта: пересечение с окном «старт − 30 мин … финиш + 30 мин» (как правило сервера 5.2). */
export const RACE_WINDOW_MS = 30 * 60_000
/** Предел файла на сервере. */
export const MAX_IMPORT_FILE_BYTES = 20 * 1024 * 1024

/** Поля тренировки, нужные правилу дублей (подходит `Workout` из API и пример из фикстуры). */
export interface DuplicateCandidate {
  id: number
  sportType: string
  status: string
  startedAt: number | null
  durationSeconds: number | null
  source?: string | null
  isDeleted?: boolean
}

/** Поля черновика, нужные правилу дублей. */
export interface DuplicateDraft {
  startedAt: number
  durationSeconds: number
  elapsedSeconds: number
}

/**
 * [candidate] — дубль черновика с видом спорта [sport]: тот же вид, начало ±3 мин, длительность ±10 %. Для
 * тренировки-старта (COMPETITION) — пересечение по времени с окном старта ± 30 мин; часы пишут ориентирование и бегом.
 */
export function isDuplicate(draft: DuplicateDraft, sport: string, candidate: DuplicateCandidate): boolean {
  if (candidate.isDeleted || candidate.status !== 'COMPLETED') return false
  const start = candidate.startedAt
  if (start == null) return false
  if (candidate.source === 'COMPETITION') {
    if (sport !== 'ORIENTEERING' && sport !== 'RUNNING') return false
    const windowStart = start - RACE_WINDOW_MS
    const windowEnd = start + (candidate.durationSeconds ?? 0) * 1000 + RACE_WINDOW_MS
    const draftEnd = draft.startedAt + Math.max(draft.elapsedSeconds, draft.durationSeconds) * 1000
    return draft.startedAt <= windowEnd && draftEnd >= windowStart
  }
  if (candidate.sportType !== sport) return false
  if (Math.abs(start - draft.startedAt) > DUPLICATE_START_TOLERANCE_MS) return false
  const duration = candidate.durationSeconds
  if (duration == null || duration <= 0) return false
  return Math.abs(draft.durationSeconds - duration) <= duration * DUPLICATE_DURATION_TOLERANCE
}

/** Ближайший по началу дубль; `null` — нет. */
export function findDuplicate<W extends DuplicateCandidate>(draft: DuplicateDraft, sport: string, existing: W[]): W | null {
  let best: W | null = null
  for (const w of existing) {
    if (!isDuplicate(draft, sport, w)) continue
    if (best == null || Math.abs((w.startedAt ?? 0) - draft.startedAt) < Math.abs((best.startedAt ?? 0) - draft.startedAt))
      best = w
  }
  return best
}

/** Каденс для дневника: у бега — шагов в минуту (в файлах — шаги одной ноги, × 2), у велосипеда — как есть. */
export function cadenceFor(draft: WorkoutDraft, sport: string): number | null {
  const cadence = draft.avgCadence ?? null
  if (cadence == null) return null
  if (sport === 'RUNNING') return cadence * 2
  if (sport === 'CYCLING') return cadence
  return null
}

function hasDistance(sport: string): boolean {
  return sport !== 'STRENGTH'
}

/** Новая тренировка из черновика: `source = FILE`; у «Силы / ОФП» без трека, дистанции и набора. */
export function newWorkoutRequest(
  draft: WorkoutDraft,
  sport: string,
  rpe: number | null,
  plannedSessionId: number | null,
  workoutType: string | null,
): WorkoutRequest {
  const withDistance = hasDistance(sport)
  const cadence = cadenceFor(draft, sport)
  return {
    workoutId: null,
    sportType: sport,
    status: 'COMPLETED',
    scheduledDate: null,
    startedAt: draft.startedAt,
    durationSeconds: draft.durationSeconds,
    distanceMeters: withDistance ? (draft.distanceMeters ?? null) : null,
    elevationGainMeters: withDistance ? (draft.elevationGainMeters ?? null) : null,
    notes: null,
    trackEncoded: withDistance ? (draft.trackEncoded ?? null) : null,
    heartRateEncoded: draft.heartRateEncoded ?? null,
    avgHeartRate: draft.avgHeartRate ?? null,
    maxHeartRate: draft.maxHeartRate ?? null,
    plannedSessionId,
    workoutType,
    rpe,
    source: 'FILE',
    laps: draft.laps,
    runDetails: sport === 'RUNNING' && cadence != null ? { cadenceSpm: cadence } : null,
    bikeDetails:
      sport === 'CYCLING' && (draft.avgCadence != null || draft.avgPowerWatts != null)
        ? { cadenceRpm: draft.avgCadence ?? null, powerWatts: draft.avgPowerWatts ?? null }
        : null,
    skiDetails: null,
  }
}

/** Существующая тренировка — поля, которые переносит или сохраняет замена. */
export interface ReplaceTarget extends DuplicateCandidate {
  scheduledDate: number | null
  distanceMeters: number | null
  elevationGainMeters: number | null
  notes: string | null
  trackEncoded: string | null
  heartRateEncoded?: string | null
  avgHeartRate?: number | null
  maxHeartRate?: number | null
  plannedSessionId?: number | null
  workoutType?: string | null
  rpe?: number | null
  laps?: WorkoutLap[]
  manualZoneSeconds?: number[] | null
  runDetails: { cadenceSpm: number | null } | null
  bikeDetails: { cadenceRpm: number | null; powerWatts: number | null } | null
  skiDetails: { style: string | null } | null
}

/** Пересчёт строки кодека (трек `lat:lon:t` или пульс `t:bpm`) к новому началу — сдвиг смещения в секундах. */
function shiftEncoded(encoded: string, offsetIndex: number, shiftSeconds: number): string {
  if (shiftSeconds === 0) return encoded
  return encoded
    .split(';')
    .map((chunk) => {
      const fields = chunk.split(':')
      const offset = parseInt(fields[offsetIndex], 10)
      if (Number.isNaN(offset)) return chunk
      fields[offsetIndex] = String(offset + shiftSeconds)
      return fields.join(':')
    })
    .join(';')
}

/**
 * «Заменить трек и пульс из файла»: в дубль переносится всё измеренное — трек, пульс, круги, каденс и мощность,
 * длительность, дистанция и набор. RPE, заметка, тип и привязка к плану остаются; если их не было — с экрана проверки.
 * У тренировки-старта время начала, длительность, дистанция и набор — от результатов, трек и пульс сдвигаются к её
 * началу (точки до старта по чипу — с отрицательным смещением). Источник — FILE, у старта не меняется (`null`).
 */
export function replaceRequest(
  draft: WorkoutDraft,
  existing: ReplaceTarget,
  rpe: number | null,
  plannedSessionId: number | null,
  workoutTypeFromPlan: string | null,
): WorkoutRequest {
  const isRace = existing.source === 'COMPETITION'
  const start = isRace ? (existing.startedAt ?? draft.startedAt) : draft.startedAt
  const shiftSeconds = Math.floor((draft.startedAt - start) / 1000)
  const withDistance = hasDistance(existing.sportType)
  const track = withDistance && draft.trackEncoded ? shiftEncoded(draft.trackEncoded, 2, shiftSeconds) : null
  const heartRate = draft.heartRateEncoded ? shiftEncoded(draft.heartRateEncoded, 0, shiftSeconds) : null
  const cadence = cadenceFor(draft, existing.sportType)
  const pick = (fromFile: number | null | undefined, old: number | null): number | null =>
    !withDistance ? old : isRace ? (old ?? fromFile ?? null) : (fromFile ?? old)
  return {
    workoutId: existing.id,
    sportType: existing.sportType,
    status: existing.status,
    scheduledDate: existing.scheduledDate,
    startedAt: start,
    durationSeconds: isRace ? (existing.durationSeconds ?? draft.durationSeconds) : draft.durationSeconds,
    distanceMeters: pick(draft.distanceMeters, existing.distanceMeters),
    elevationGainMeters: pick(draft.elevationGainMeters, existing.elevationGainMeters),
    notes: existing.notes,
    trackEncoded: track ?? existing.trackEncoded,
    heartRateEncoded: heartRate ?? existing.heartRateEncoded ?? null,
    avgHeartRate: heartRate ? (draft.avgHeartRate ?? null) : (existing.avgHeartRate ?? null),
    maxHeartRate: heartRate ? (draft.maxHeartRate ?? null) : (existing.maxHeartRate ?? null),
    plannedSessionId: existing.plannedSessionId ?? plannedSessionId,
    workoutType: existing.workoutType ?? workoutTypeFromPlan,
    rpe: existing.rpe ?? rpe,
    // Ручные зоны остаются: с пульсом из файла они не учитываются, но не теряются (этап 4е).
    manualZoneSeconds: existing.manualZoneSeconds ?? null,
    source: isRace ? null : 'FILE',
    laps:
      draft.laps.length > 0
        ? draft.laps.map((l) => ({
            ...l,
            startOffsetSeconds: l.startOffsetSeconds + shiftSeconds,
            endOffsetSeconds: l.endOffsetSeconds + shiftSeconds,
          }))
        : (existing.laps ?? []),
    runDetails:
      existing.sportType === 'RUNNING' && cadence != null ? { cadenceSpm: cadence } : existing.runDetails,
    bikeDetails:
      existing.sportType === 'CYCLING' && (cadence != null || draft.avgPowerWatts != null)
        ? {
            cadenceRpm: cadence ?? existing.bikeDetails?.cadenceRpm ?? null,
            powerWatts: draft.avgPowerWatts ?? existing.bikeDetails?.powerWatts ?? null,
          }
        : existing.bikeDetails,
    skiDetails: existing.skiDetails,
  }
}

/** Текст ошибки разбора по коду сервера. */
export function importErrorText(code: string): string {
  switch (code) {
    case 'UNSUPPORTED_FORMAT':
      return 'Это не файл тренировки. Поддерживаются FIT, GPX и TCX'
    case 'CORRUPTED':
      return 'Файл повреждён — тренировку прочитать не удалось'
    case 'NO_TIME':
      return 'В файле нет времени — похоже, это маршрут, а не тренировка'
    case 'NO_ACTIVITY':
      return 'В файле нет тренировки'
    case 'FILE_TOO_LARGE':
      return 'Файл больше 20 МБ'
    default:
      return code || 'Не удалось разобрать файл'
  }
}

/** Подпись производителя. */
export function sourceAppLabel(app: string | null | undefined): string | null {
  switch (app) {
    case 'garmin':
      return 'Garmin'
    case 'polar':
      return 'Polar'
    case 'suunto':
      return 'Suunto'
    case 'coros':
      return 'Coros'
    case 'wahoo':
      return 'Wahoo'
    case 'strava':
      return 'Strava'
    default:
      return null
  }
}
