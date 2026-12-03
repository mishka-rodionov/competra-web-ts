/**
 * Показ цвета выполнения плана (этап 4д, раздел 13.2 спеки `training-plan-stages-3-4.md`) — как на Android
 * (`ComplianceUi.kt`). Цвета — CSS-переменные `--les-compliance-*` (`src/index.css`), в светлой и тёмной теме; рядом
 * с цветом всегда процент или подпись.
 */
import type { PlanProgress } from '../../lib/diaryPlan'
import { progressComplianceLevel, type PlanCompliance } from '../../lib/planCompliance'
import { complianceColor, complianceFill } from './complianceFormat'
import { planProgressParts } from './diaryFormat'

/** «План 6 ч · сделано 4 ч 40 мин (78 %) · 4 из 5» — процент цветом шкалы; без плана — ничего. */
export function PlanProgressText({ progress }: { progress: PlanProgress }) {
  const parts = planProgressParts(progress)
  if (!parts) return null
  const level = progressComplianceLevel(progress)
  const color = level ? complianceColor(level) : null
  return (
    <>
      {parts.before}
      {parts.percent != null && (
        <>
          {' ('}
          <span className="font-medium" style={color ? { color } : undefined}>
            {parts.percent}
          </span>
          {')'}
        </>
      )}
      {parts.after}
    </>
  )
}

/** Полоска выполнения под числом дня: по отрезку на каждую выполненную плановую с долей. */
export function ComplianceStrip({ items, className = '' }: { items: PlanCompliance[]; className?: string }) {
  if (items.length === 0) return null
  const label = `План: ${items.map((c) => `${c.percent} %`).join(', ')}`
  return (
    <span className={`flex h-[3px] gap-px ${className}`} role="img" aria-label={label} title={label}>
      {items.map((c, i) => (
        <span key={i} className="flex-1 rounded-sm" style={{ background: complianceFill(c) ?? undefined }} />
      ))}
    </span>
  )
}
