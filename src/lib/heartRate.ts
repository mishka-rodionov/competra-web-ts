import type { TrackPoint } from './trackCodec'

/** Отсчёт пульса тренировки: время (Unix ms) и пульс, уд/мин. */
export interface HeartRateSample {
  timestampMs: number
  bpm: number
}

const SAMPLE_SEPARATOR = ';'
const FIELD_SEPARATOR = ':'

/** Пульс вне этого диапазона — шум датчика, в разбор не идёт. */
export const MIN_VALID_BPM = 25
export const MAX_VALID_BPM = 240

/**
 * Пульс тренировки одной строкой: отсчёты через `;`, поля через `:` — `tOffsetSec:bpm`, смещение
 * в секундах от `startedAt`. Копии — в competra-android (`domain/diary/HeartRateCodec.kt`) и eSport
 * (`domain/diary/HeartRateCodec.kt`); при изменении формата править все.
 */
export const HeartRateCodec = {
  encode(startedAtMs: number, samples: HeartRateSample[]): string {
    return samples.map((s) => `${Math.trunc((s.timestampMs - startedAtMs) / 1000)}${FIELD_SEPARATOR}${s.bpm}`).join(SAMPLE_SEPARATOR)
  },

  /** Битые фрагменты и неправдоподобный пульс пропускаются. */
  decode(startedAtMs: number, encoded: string | null | undefined): HeartRateSample[] {
    if (!encoded?.trim()) return []
    const result: HeartRateSample[] = []
    for (const chunk of encoded.split(SAMPLE_SEPARATOR)) {
      const fields = chunk.split(FIELD_SEPARATOR)
      if (fields.length !== 2) continue
      const offset = fields[0].trim()
      const value = fields[1].trim()
      if (!/^-?\d+$/.test(offset) || !/^-?\d+$/.test(value)) continue
      const bpm = parseInt(value, 10)
      if (bpm < MIN_VALID_BPM || bpm > MAX_VALID_BPM) continue
      result.push({ timestampMs: startedAtMs + parseInt(offset, 10) * 1000, bpm })
    }
    return result
  },
}

/** Средний (среднее отсчётов с округлением) и максимальный пульс; `null` — отсчётов нет. */
export function heartRateAggregates(samples: HeartRateSample[]): { avgBpm: number; maxBpm: number } | null {
  if (samples.length === 0) return null
  const sum = samples.reduce((acc, s) => acc + s.bpm, 0)
  return { avgBpm: Math.round(sum / samples.length), maxBpm: Math.max(...samples.map((s) => s.bpm)) }
}

export const ZONE_COUNT = 5
export const ZONE_PERCENTS = [50, 60, 70, 80, 90, 100]

/**
 * Пять пульсовых зон: границы 50–60–70–80–90–100 % от ЧСС макс, при ЧСС покоя — от резерва
 * (Карвонен). Порт `HeartRateZones` из competra-android: целочисленное округление половины вверх,
 * возраст — полных лет по UTC-датам, так что границы на обеих платформах совпадают.
 */
export interface HeartRateZones {
  maxHeartRate: number
  restingHeartRate: number | null
  isMaxEstimated: boolean
  /** Шесть границ: зона i (1..5) — пульс от bounds[i-1] до bounds[i] − 1, зона 5 — от bounds[4]. */
  bounds: number[]
}

/** Полных лет на nowMs по UTC; `null` — дата не задана или в будущем. */
export function ageYears(birthDateMs: number | null | undefined, nowMs: number): number | null {
  if (birthDateMs == null || birthDateMs <= 0 || birthDateMs > nowMs) return null
  const birth = new Date(birthDateMs)
  const now = new Date(nowMs)
  let age = now.getUTCFullYear() - birth.getUTCFullYear()
  const beforeBirthday =
    now.getUTCMonth() < birth.getUTCMonth() || (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() < birth.getUTCDate())
  if (beforeBirthday) age--
  return age
}

/** Оценка ЧСС макс `208 − 0,7 × возраст` с округлением; `null` — нет даты рождения. */
export function estimateMaxHeartRate(birthDateMs: number | null | undefined, nowMs: number): number | null {
  const age = ageYears(birthDateMs, nowMs)
  if (age == null) return null
  return Math.floor((2080 - 7 * age + 5) / 10)
}

function zoneBound(max: number, resting: number | null, percent: number): number {
  return resting == null ? Math.floor((max * percent + 50) / 100) : resting + Math.floor(((max - resting) * percent + 50) / 100)
}

/** Зоны по профилю; без ЧСС макс — оценка по возрасту; нет и даты рождения — `null`. */
export function heartRateZones(
  maxHeartRate: number | null | undefined,
  restingHeartRate: number | null | undefined,
  birthDateMs: number | null | undefined,
  nowMs: number = Date.now(),
): HeartRateZones | null {
  const estimated = maxHeartRate == null
  const max = maxHeartRate ?? estimateMaxHeartRate(birthDateMs, nowMs)
  if (max == null) return null
  const resting = restingHeartRate != null && restingHeartRate < max ? restingHeartRate : null
  return { maxHeartRate: max, restingHeartRate: resting, isMaxEstimated: estimated, bounds: ZONE_PERCENTS.map((p) => zoneBound(max, resting, p)) }
}

/** Зона пульса: 0 — ниже первой зоны, 1..5 — зоны. */
export function zoneOf(zones: HeartRateZones, bpm: number): number {
  if (bpm < zones.bounds[0]) return 0
  for (let zone = 1; zone < ZONE_COUNT; zone++) {
    if (bpm < zones.bounds[zone]) return zone
  }
  return ZONE_COUNT
}

/** Отсчёт дольше этого после предыдущего засчитывается только этим временем. */
export const MAX_SAMPLE_GAP_SEC = 5

/** Время в зонах, секунды (индекс 0 — ниже зон): отсчёт длится до следующего, но не больше 5 с; последний — 1 с. */
export function timeInZonesSec(samples: HeartRateSample[], zones: HeartRateZones): number[] {
  const result = new Array<number>(ZONE_COUNT + 1).fill(0)
  samples.forEach((sample, i) => {
    const duration =
      i < samples.length - 1
        ? Math.min(MAX_SAMPLE_GAP_SEC, Math.max(0, Math.trunc((samples[i + 1].timestampMs - sample.timestampMs) / 1000)))
        : 1
    result[zoneOf(zones, sample.bpm)] += duration
  })
  return result
}

/** Отсчёт дальше этого от точки трека к ней не привязывается. */
export const HEART_RATE_MATCH_WINDOW_MS = 5000

/** Ближайший по времени отсчёт не дальше windowMs (при равенстве — более ранний); samples — по возрастанию времени. */
export function heartRateAt(samples: HeartRateSample[], timestampMs: number, windowMs = HEART_RATE_MATCH_WINDOW_MS): number | null {
  if (samples.length === 0) return null
  let lo = 0
  let hi = samples.length - 1
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (samples[mid].timestampMs < timestampMs) lo = mid + 1
    else hi = mid
  }
  let nearest = samples[lo]
  const before = samples[lo - 1]
  if (before && Math.abs(before.timestampMs - timestampMs) <= Math.abs(nearest.timestampMs - timestampMs)) nearest = before
  return Math.abs(nearest.timestampMs - timestampMs) <= windowMs ? nearest.bpm : null
}

/** Число ступеней шкалы пульса, когда зон нет. */
export const HEART_RATE_COLOR_STEPS = 16

/** Кусок трека одного цвета: level — зона 0..5 или ступень шкалы; null — пульса рядом нет. */
export interface HeartRateChunk {
  level: number | null
  points: TrackPoint[]
}

export interface HeartRateTrackColoring {
  chunks: HeartRateChunk[]
  byZones: boolean
  minBpm: number
  maxBpm: number
}

/** Раскраска трека по пульсу в начале каждого отрезка — порт `heartRateTrackColoring` из Android. */
export function heartRateTrackColoring(
  points: TrackPoint[],
  samples: HeartRateSample[],
  zones: HeartRateZones | null,
): HeartRateTrackColoring | null {
  if (points.length < 2 || samples.length === 0) return null
  const minBpm = Math.min(...samples.map((s) => s.bpm))
  const maxBpm = Math.max(...samples.map((s) => s.bpm))
  const level = (bpm: number | null): number | null => {
    if (bpm == null) return null
    if (zones) return zoneOf(zones, bpm)
    if (maxBpm === minBpm) return Math.floor((HEART_RATE_COLOR_STEPS - 1) / 2)
    return Math.round(((bpm - minBpm) / (maxBpm - minBpm)) * (HEART_RATE_COLOR_STEPS - 1))
  }
  const edgeLevels = points.slice(0, -1).map((p) => level(heartRateAt(samples, p.timestampMs)))
  const chunks: HeartRateChunk[] = []
  let start = 0
  for (let i = 1; i <= edgeLevels.length; i++) {
    if (i === edgeLevels.length || edgeLevels[i] !== edgeLevels[start]) {
      chunks.push({ level: edgeLevels[start], points: points.slice(start, i + 1) })
      start = i
    }
  }
  return { chunks, byZones: zones != null, minBpm, maxBpm }
}

/** Цвета зон в графиках и списках (индекс 0 — ниже первой зоны), свои для каждой темы. Для canvas — через `useChartColors`. */
export const HEART_RATE_ZONE_CHART_COLORS = [0, 1, 2, 3, 4, 5].map((zone) => `var(--les-chart-zone-${zone})`)

/** Цвета зон на карте (индекс 0 — ниже первой зоны): карта светлая в обеих темах — как в Android `MapColors`. */
export const HEART_RATE_ZONE_COLORS = ['#CFD8DC', '#90A4AE', '#1E88E5', '#43A047', '#FB8C00', '#E53935']

export const HEART_RATE_ZONE_LABELS = ['Ниже Z1', 'Z1 Восстановление', 'Z2 Аэробная', 'Z3 Темповая', 'Z4 Пороговая', 'Z5 Максимальная']

/** Ступень шкалы пульса без зон: от зелёного (низкий) к красному (высокий). */
export function heartRateLevelColor(level: number): string {
  return `hsl(${Math.round(120 * (1 - level / (HEART_RATE_COLOR_STEPS - 1)))}, 82%, 50%)`
}

export const MIN_PROFILE_BPM = 30
export const MAX_PROFILE_BPM = 250

/** Проверка ЧСС профиля — как на сервере: 30–250, покоя < макс. Текст ошибки или `null`. */
export function validateProfileHeartRate(maxHeartRate: number | null, restingHeartRate: number | null): string | null {
  const inRange = (v: number) => v >= MIN_PROFILE_BPM && v <= MAX_PROFILE_BPM
  if (maxHeartRate != null && !inRange(maxHeartRate)) return `ЧСС макс должна быть от ${MIN_PROFILE_BPM} до ${MAX_PROFILE_BPM} уд/мин`
  if (restingHeartRate != null && !inRange(restingHeartRate)) return `ЧСС покоя должна быть от ${MIN_PROFILE_BPM} до ${MAX_PROFILE_BPM} уд/мин`
  if (maxHeartRate != null && restingHeartRate != null && restingHeartRate >= maxHeartRate) return 'ЧСС покоя должна быть меньше ЧСС макс'
  return null
}
