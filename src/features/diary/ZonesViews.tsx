/**
 * Ручные зоны и полосы «цель | факт» (этап 4е, раздел 13.3 спеки `training-plan-stages-3-4.md`) — как
 * `ManualZonesUi.kt` на Android. Цвета отклонений — `--les-compliance-*` (`complianceColor`), рядом с цветом всегда
 * числа.
 */
import {
  INTENSITY_BAND_LABELS,
  INTENSITY_BAND_ZONES,
  MANUAL_ZONE_PRESETS,
  MANUAL_ZONE_PRESET_LABELS,
  coveredWorkouts,
  isInsufficient,
  manualZonePresetForType,
  manualZonePresetMinutes,
  trainingsWord,
  zoneCoverageText,
  type BandComparison,
  type ZoneTargetComparison,
} from '../../lib/diaryZones'
import { HEART_RATE_ZONE_CHART_COLORS, HEART_RATE_ZONE_LABELS } from '../../lib/heartRate'
import { complianceColor } from './complianceFormat'

/**
 * Блок «Время по зонам» у тренировки без пульса: пять полей минут Z1..Z5 и быстрые заготовки по типу тренировки
 * (только заполняют поля). Заготовка типа — первой; без длительности заготовок нет.
 */
export function ManualZonesInput({
  inputs,
  onChange,
  durationSeconds,
  workoutType,
  error,
}: {
  inputs: string[]
  onChange: (inputs: string[]) => void
  durationSeconds: number | null
  workoutType: string | null
  error: string | null
}) {
  const typePreset = manualZonePresetForType(workoutType)
  const presets = typePreset ? [typePreset, ...MANUAL_ZONE_PRESETS.filter((p) => p !== typePreset)] : MANUAL_ZONE_PRESETS
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-fg">Время по зонам</span>
      <span className="text-sm text-on-surface-variant">
        Без пульсометра: сколько минут было в каждой зоне. Необязательно.
      </span>
      {durationSeconds != null && durationSeconds > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                const minutes = manualZonePresetMinutes(preset, durationSeconds)
                if (minutes) onChange(minutes.map((m) => (m === 0 ? '' : String(m))))
              }}
              className="rounded-full border border-outline px-3 py-1 text-sm text-fg"
            >
              {MANUAL_ZONE_PRESET_LABELS[preset]}
            </button>
          ))}
        </div>
      )}
      {inputs.map((value, index) => {
        const zone = index + 1
        return (
          <label key={zone} className="flex items-center gap-2">
            <span className="inline-block h-8 w-1.5 rounded-sm" style={{ backgroundColor: HEART_RATE_ZONE_CHART_COLORS[zone] }} />
            <span className="flex-1 text-sm text-fg">{HEART_RATE_ZONE_LABELS[zone]}</span>
            <input
              type="text"
              inputMode="numeric"
              value={value}
              aria-label={`${HEART_RATE_ZONE_LABELS[zone]}, минут`}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 4)
                onChange(inputs.map((old, i) => (i === index ? digits : old)))
              }}
              className="w-20 rounded-md border border-outline bg-surface px-2 py-1 text-right text-sm text-fg"
            />
            <span className="w-8 text-sm text-on-surface-variant">мин</span>
          </label>
        )
      })}
      {error && <span className="text-sm text-error">{error}</span>}
    </div>
  )
}

/**
 * Сравнение распределения недели или блока с целью блока: три полосы «Лёгкая (Z1–Z2): цель 80 % → 72 %» — факт цветом
 * отклонения, полоска факта с чертой цели. Мало данных — «Мало данных по зонам: по 2 из 6 тренировок».
 */
export function ZoneTargetBars({ comparison }: { comparison: ZoneTargetComparison }) {
  const t = comparison.totals
  if (isInsufficient(comparison)) {
    return (
      <span className="text-sm text-on-surface-variant">
        Мало данных по зонам: по {coveredWorkouts(t)} из {t.workoutsCount} {trainingsWord(t.workoutsCount)}
      </span>
    )
  }
  return (
    <div className="flex flex-col gap-1.5">
      {comparison.bands.map((band) => (
        <BandRow key={band.band} band={band} />
      ))}
      <span className="text-xs text-on-surface-variant">{zoneCoverageText(t.workoutsCount, t.byHeartRate, t.manual)}</span>
    </div>
  )
}

function BandRow({ band }: { band: BandComparison }) {
  const color = complianceColor(band.level) ?? 'var(--les-fg)'
  const label = INTENSITY_BAND_LABELS[band.band]
  return (
    <div className="flex flex-col gap-0.5" aria-label={`${label}: цель ${band.targetPercent} %, факт ${band.factPercent} %`}>
      <span className="text-sm text-fg">
        {label} ({INTENSITY_BAND_ZONES[band.band]}): цель {band.targetPercent} % →{' '}
        <span className="font-medium" style={{ color }}>
          {band.factPercent} %
        </span>
      </span>
      <div className="relative h-2.5 w-full rounded-full bg-surface-variant">
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, band.factPercent)}%`, backgroundColor: color }} />
        <div
          className="absolute top-0 h-full w-0.5 bg-fg"
          style={{ left: `calc(${Math.min(100, band.targetPercent)}% - 1px)` }}
          title={`Цель ${band.targetPercent} %`}
        />
      </div>
    </div>
  )
}
