/**
 * Цвета шкалы выполнения плана (этап 4д) — CSS-переменные `--les-compliance-*` из `src/index.css` (светлая и тёмная
 * тема, те же HEX, что `PlanComplianceColors` на Android). Компоненты показа — `ComplianceViews.tsx`.
 */
import type { PlanCompliance, PlanComplianceLevel } from '../../lib/planCompliance'

/** Цвет уровня (CSS); `null` — нейтральный (цвет вида спорта, как раньше). */
export function complianceColor(level: PlanComplianceLevel): string | null {
  switch (level) {
    case 'GREEN':
      return 'var(--les-compliance-green)'
    case 'YELLOW':
      return 'var(--les-compliance-yellow)'
    case 'ORANGE':
      return 'var(--les-compliance-orange)'
    case 'MISSED':
      return 'var(--les-compliance-missed)'
    case 'SKIPPED':
      return 'var(--les-compliance-skipped)'
    default:
      return null
  }
}

/** Цвет заливки (полоса карточки, полоска дня) — только у плановой с долей выполнения. */
export function complianceFill(c: PlanCompliance | null | undefined): string | null {
  return c && c.percent != null ? complianceColor(c.level) : null
}
