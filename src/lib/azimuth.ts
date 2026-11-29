/**
 * Разбор азимутной тренировки (спека `competra-android/docs/specs/azimuth-training.md`) — порт
 * геометрии, фильтра Калмана и расчёта итогов из Android `:domain`
 * (`com.competra.domain.diary.azimuth`: `AzimuthGeometry.kt`, `ConstantVelocityKalman.kt`,
 * `AzimuthTrackAnalysis.kt`, `AzimuthSummary.kt`). Порядок арифметики тот же, что в Kotlin, чтобы
 * профиль, раскраска и итоги совпадали с телефоном; общие тестовые примеры —
 * `scripts/azimuth-fixtures.json`, проверка — `pnpm check:azimuth`.
 *
 * Файл без импортов значений: его запускает и Node (проверка примеров) без сборщика.
 */

/** Точка трека (совместима с `TrackPoint` из `trackCodec.ts`). */
export interface AzimuthTrackPoint {
  lat: number
  lon: number
  timestampMs: number
}

/** Точка тренировочной дистанции. */
export interface CoursePoint {
  label: string
  latitude: number
  longitude: number
}

/** Итог перегона, посчитанный телефоном во время бега. Отклонения: `+` — справа, `−` — слева. */
export interface AzimuthLegResult {
  legIndex: number
  fromLabel: string
  toLabel: string
  lengthMeters: number
  durationSeconds: number | null
  maxDeviationMeters: number | null
  meanDeviationMeters: number | null
  rmsDeviationMeters: number | null
  finishMissMeters: number | null
  angularErrorDeg: number | null
  outOfCorridorSeconds: number | null
  searchSeconds: number | null
  isSkipped: boolean
  hasPoorGps: boolean
  startOffsetSeconds: number | null
  endOffsetSeconds: number | null
}

/** Пороги разбора — копия `AzimuthDefaults` (Android). */
export const AzimuthDefaults = {
  CORRIDOR_HALF_WIDTH_M: 20,
  SYSTEMATIC_DRIFT_MIN_LEG_M: 100,
  DECLINATION_MATCH_DEG: 1.5,
  DECLINATION_MIN_DEG: 2.0,
  KALMAN_ACCEL_NOISE_MPS2: 1.0,
  KALMAN_INITIAL_VELOCITY_VARIANCE: 9.0,
  KALMAN_RESET_GAP_MS: 15_000,
  ANALYSIS_GPS_ACCURACY_M: 8.0,
} as const

export const EARTH_RADIUS_M = 6_371_000.0
const DEG_TO_RAD = Math.PI / 180.0
const RAD_TO_DEG = 180.0 / Math.PI

export function degToRad(deg: number): number {
  return deg * DEG_TO_RAD
}

export function radToDeg(rad: number): number {
  return rad * RAD_TO_DEG
}

/** Плоская проекция вокруг точки: x — на восток, y — на север, метры. */
export class LocalFrame {
  readonly originLat: number
  readonly originLon: number
  private readonly cosLat: number

  constructor(originLat: number, originLon: number) {
    this.originLat = originLat
    this.originLon = originLon
    this.cosLat = Math.cos(degToRad(originLat))
  }

  x(lon: number): number {
    return degToRad(lon - this.originLon) * this.cosLat * EARTH_RADIUS_M
  }

  y(lat: number): number {
    return degToRad(lat - this.originLat) * EARTH_RADIUS_M
  }

  latitude(y: number): number {
    return this.originLat + radToDeg(y / EARTH_RADIUS_M)
  }

  longitude(x: number): number {
    return this.originLon + radToDeg(x / (EARTH_RADIUS_M * this.cosLat))
  }
}

/** Перегон по прямой A → B в проекции вокруг A. */
export class LegGeometry {
  private readonly frame: LocalFrame
  private readonly bx: number
  private readonly by: number
  readonly lengthMeters: number
  /** Направление от севера по часовой, [0°, 360°). */
  readonly bearingDeg: number

  constructor(fromLat: number, fromLon: number, toLat: number, toLon: number) {
    this.frame = new LocalFrame(fromLat, fromLon)
    this.bx = this.frame.x(toLon)
    this.by = this.frame.y(toLat)
    this.lengthMeters = Math.hypot(this.bx, this.by)
    this.bearingDeg = (radToDeg(Math.atan2(this.bx, this.by)) + 360.0) % 360.0
  }

  /** Продвижение вдоль линии, м. */
  progress(lat: number, lon: number): number {
    if (this.lengthMeters === 0) return 0
    return (this.frame.x(lon) * this.bx + this.frame.y(lat) * this.by) / this.lengthMeters
  }

  /** Отклонение со знаком, м: `+` — справа по ходу. */
  deviation(lat: number, lon: number): number {
    if (this.lengthMeters === 0) return 0
    return (this.frame.x(lon) * this.by - this.frame.y(lat) * this.bx) / this.lengthMeters
  }
}

interface Axis {
  pos: number
  vel: number
  p00: number
  p01: number
  p11: number
}

function axisInit(axis: Axis, z: number, r: number) {
  axis.pos = z
  axis.vel = 0
  axis.p00 = r
  axis.p01 = 0
  axis.p11 = AzimuthDefaults.KALMAN_INITIAL_VELOCITY_VARIANCE
}

function axisPredict(axis: Axis, dt: number, q: number) {
  const dt2 = dt * dt
  axis.pos += axis.vel * dt
  const n00 = axis.p00 + 2.0 * dt * axis.p01 + dt2 * axis.p11 + (q * dt2 * dt2) / 4.0
  const n01 = axis.p01 + dt * axis.p11 + (q * dt2 * dt) / 2.0
  const n11 = axis.p11 + q * dt2
  axis.p00 = n00
  axis.p01 = n01
  axis.p11 = n11
}

function axisCorrect(axis: Axis, z: number, r: number) {
  const s = axis.p00 + r
  const k0 = axis.p00 / s
  const k1 = axis.p01 / s
  const innovation = z - axis.pos
  axis.pos += k0 * innovation
  axis.vel += k1 * innovation
  const n00 = (1.0 - k0) * axis.p00
  const n01 = (1.0 - k0) * axis.p01
  const n11 = axis.p11 - k1 * axis.p01
  axis.p00 = n00
  axis.p01 = n01
  axis.p11 = n11
}

/** Фильтр Калмана «постоянная скорость» по двум независимым осям. */
export class ConstantVelocityKalman {
  private readonly axisX: Axis = { pos: 0, vel: 0, p00: 0, p01: 0, p11: 0 }
  private readonly axisY: Axis = { pos: 0, vel: 0, p00: 0, p01: 0, p11: 0 }
  private lastTimestampMs: number | null = null
  private readonly accelNoise: number

  constructor(accelNoise: number = AzimuthDefaults.KALMAN_ACCEL_NOISE_MPS2) {
    this.accelNoise = accelNoise
  }

  update(x: number, y: number, timestampMs: number, accuracyM: number): { x: number; y: number; vx: number; vy: number } {
    const r = accuracyM * accuracyM
    const last = this.lastTimestampMs
    const dtMs = last == null ? -1 : timestampMs - last
    if (last == null || dtMs < 0 || dtMs > AzimuthDefaults.KALMAN_RESET_GAP_MS) {
      axisInit(this.axisX, x, r)
      axisInit(this.axisY, y, r)
    } else {
      const dt = dtMs / 1000.0
      if (dt > 0) {
        const q = this.accelNoise * this.accelNoise
        axisPredict(this.axisX, dt, q)
        axisPredict(this.axisY, dt, q)
      }
      axisCorrect(this.axisX, x, r)
      axisCorrect(this.axisY, y, r)
    }
    this.lastTimestampMs = timestampMs
    return { x: this.axisX.pos, y: this.axisY.pos, vx: this.axisX.vel, vy: this.axisY.vel }
  }
}

/** Точка сглаженного трека; `index` — индекс в исходном треке. */
export interface SmoothedTrackPoint {
  index: number
  timestampMs: number
  lat: number
  lon: number
}

/** Сглаживает трек фильтром в проекции вокруг первой точки (точность постоянная). */
export function smoothTrack(track: AzimuthTrackPoint[], accuracyM: number = AzimuthDefaults.ANALYSIS_GPS_ACCURACY_M): SmoothedTrackPoint[] {
  if (track.length === 0) return []
  const frame = new LocalFrame(track[0].lat, track[0].lon)
  const kalman = new ConstantVelocityKalman()
  return track.map((point, index) => {
    const f = kalman.update(frame.x(point.lon), frame.y(point.lat), point.timestampMs, accuracyM)
    return { index, timestampMs: point.timestampMs, lat: frame.latitude(f.y), lon: frame.longitude(f.x) }
  })
}

export interface LegProfilePoint {
  trackIndex: number
  timestampMs: number
  progressMeters: number
  deviationMeters: number
  /** После пересечения перпендикуляра через КП — поиск КП. */
  isSearch: boolean
}

export interface LegProfile {
  legIndex: number
  lengthMeters: number
  fromLat: number
  fromLon: number
  toLat: number
  toLon: number
  points: LegProfilePoint[]
}

function positionAt(smoothed: SmoothedTrackPoint[], timestampMs: number): SmoothedTrackPoint | null {
  let found: SmoothedTrackPoint | null = null
  for (const p of smoothed) if (p.timestampMs <= timestampMs) found = p
  return found ?? smoothed[0] ?? null
}

/** Профили перегонов: трек режется по сохранённым смещениям; после пропуска КП начало — сглаженная позиция. */
export function legProfiles(points: CoursePoint[], legs: AzimuthLegResult[], smoothed: SmoothedTrackPoint[], workoutStartedAtMs: number): LegProfile[] {
  const sorted = [...legs].sort((a, b) => a.legIndex - b.legIndex)
  const result: LegProfile[] = []
  for (const leg of sorted) {
    if (leg.startOffsetSeconds == null || leg.endOffsetSeconds == null) continue
    const to = points[leg.legIndex + 1]
    const course = points[leg.legIndex]
    if (to == null || course == null) continue
    const startMs = workoutStartedAtMs + leg.startOffsetSeconds * 1000
    const endMs = workoutStartedAtMs + leg.endOffsetSeconds * 1000
    const previousSkipped = sorted.some((it) => it.legIndex === leg.legIndex - 1 && it.isSkipped)
    const origin = previousSkipped ? positionAt(smoothed, startMs) : null
    const fromLat = origin?.lat ?? course.latitude
    const fromLon = origin?.lon ?? course.longitude
    const geometry = new LegGeometry(fromLat, fromLon, to.latitude, to.longitude)
    let search = false
    const profile: LegProfilePoint[] = []
    for (const p of smoothed) {
      if (p.timestampMs < startMs || p.timestampMs > endMs) continue
      const s = geometry.progress(p.lat, p.lon)
      if (s >= geometry.lengthMeters) search = true
      profile.push({ trackIndex: p.index, timestampMs: p.timestampMs, progressMeters: s, deviationMeters: geometry.deviation(p.lat, p.lon), isSearch: search })
    }
    result.push({ legIndex: leg.legIndex, lengthMeters: geometry.lengthMeters, fromLat, fromLon, toLat: to.latitude, toLon: to.longitude, points: profile })
  }
  return result
}

/** Уровень раскраски: в коридоре / до 2W / дальше / поиск КП и вне перегонов. */
export type DeviationLevel = 'INSIDE' | 'NEAR' | 'FAR' | 'NONE'

export function levelOf(point: LegProfilePoint, corridorHalfWidthMeters: number): DeviationLevel {
  if (point.isSearch) return 'NONE'
  const absD = Math.abs(point.deviationMeters)
  if (absD <= corridorHalfWidthMeters) return 'INSIDE'
  if (absD <= 2.0 * corridorHalfWidthMeters) return 'NEAR'
  return 'FAR'
}

/** Цвета уровней — те же, что на Android (`deviationLevelColor`). */
export const DEVIATION_LEVEL_COLORS: Record<DeviationLevel, string> = {
  INSIDE: '#2E7D32',
  NEAR: '#F9A825',
  FAR: '#C62828',
  NONE: '#9E9E9E',
}

export interface DeviationChunk {
  level: DeviationLevel
  points: AzimuthTrackPoint[]
}

/** Куски трека одного уровня; соседние куски делят граничную точку. */
export function deviationColoring(smoothed: SmoothedTrackPoint[], profiles: LegProfile[], corridorHalfWidthMeters: number): DeviationChunk[] {
  if (smoothed.length < 2) return []
  const levels: DeviationLevel[] = smoothed.map(() => 'NONE')
  for (const profile of profiles) {
    for (const p of profile.points) levels[p.trackIndex] = levelOf(p, corridorHalfWidthMeters)
  }
  const toPoint = (p: SmoothedTrackPoint): AzimuthTrackPoint => ({ lat: p.lat, lon: p.lon, timestampMs: p.timestampMs })
  const chunks: DeviationChunk[] = []
  let current: AzimuthTrackPoint[] = [toPoint(smoothed[0])]
  let level = levels[0]
  for (let i = 1; i < smoothed.length; i++) {
    const point = toPoint(smoothed[i])
    if (levels[i] !== level) {
      current.push(point)
      chunks.push({ level, points: current })
      current = [point]
      level = levels[i]
    } else {
      current.push(point)
    }
  }
  if (current.length > 1) chunks.push({ level, points: current })
  return chunks
}

export interface AzimuthSummary {
  /** Систематический увод, `+` — вправо; null — нет взятых перегонов длиннее 100 м. */
  systematicDriftDeg: number | null
  driftSpreadDeg: number | null
  driftLegsCount: number
  inCorridorShare: number | null
  totalSearchSeconds: number
  legsCompleted: number
  legsSkipped: number
  hasPoorGps: boolean
}

/** Итоги тренировки по сохранённым перегонам. */
export function azimuthSummary(legs: AzimuthLegResult[]): AzimuthSummary {
  const errors = legs
    .filter((it) => !it.isSkipped && it.lengthMeters > AzimuthDefaults.SYSTEMATIC_DRIFT_MIN_LEG_M)
    .map((it) => it.angularErrorDeg)
    .filter((it): it is number => it != null)
  const mean = errors.length === 0 ? null : errors.reduce((a, b) => a + b, 0) / errors.length
  const spread = mean == null ? null : Math.sqrt(errors.reduce((acc, it) => acc + (it - mean) * (it - mean), 0) / errors.length)

  let corridorSeconds = 0
  let outSeconds = 0
  for (const leg of legs) {
    if (leg.durationSeconds == null) continue
    corridorSeconds += Math.max(0, leg.durationSeconds - (leg.searchSeconds ?? 0))
    outSeconds += leg.outOfCorridorSeconds ?? 0
  }
  const share = corridorSeconds > 0 ? Math.min(1, Math.max(0, 1.0 - outSeconds / corridorSeconds)) : null

  return {
    systematicDriftDeg: mean,
    driftSpreadDeg: spread,
    driftLegsCount: errors.length,
    inCorridorShare: share,
    totalSearchSeconds: legs.reduce((acc, it) => acc + (it.searchSeconds ?? 0), 0),
    legsCompleted: legs.filter((it) => !it.isSkipped).length,
    legsSkipped: legs.filter((it) => it.isSkipped).length,
    hasPoorGps: legs.some((it) => it.hasPoorGps),
  }
}

/** Совпадает ли увод с магнитным склонением района (восточное — `+`). */
export function driftMatchesDeclination(summary: AzimuthSummary, declinationDeg: number): boolean {
  const drift = summary.systematicDriftDeg
  if (drift == null) return false
  return Math.abs(declinationDeg) >= AzimuthDefaults.DECLINATION_MIN_DEG && Math.abs(drift - declinationDeg) < AzimuthDefaults.DECLINATION_MATCH_DEG
}
