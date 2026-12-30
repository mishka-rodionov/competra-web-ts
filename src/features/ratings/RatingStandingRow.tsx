import type { RatingStanding } from '../../types/rating'
import { startsCountLabel } from './labels'

const RANK_BADGE_CLASS: Record<number, string> = {
  1: 'bg-medal-gold text-on-medal',
  2: 'bg-medal-silver text-on-medal',
  3: 'bg-medal-bronze text-on-medal',
}

interface RatingStandingRowProps {
  standing: RatingStanding
  onClick: () => void
  /** Режим выбора строк для объединения: клик переключает выбор вместо перехода. */
  selectable?: boolean
  selected?: boolean
}

export function RatingStandingRow({ standing, onClick, selectable, selected }: RatingStandingRowProps) {
  const isTopThree = standing.rank >= 1 && standing.rank <= 3
  const badgeClass = RANK_BADGE_CLASS[standing.rank] ?? 'bg-surface-variant text-on-surface-variant'
  const background = selected ? 'bg-primary/10 border-primary' : isTopThree ? 'bg-primary-container/30' : 'bg-surface'

  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-lg border border-outline-variant p-3 text-left hover:bg-surface-variant/40 ${background}`}
    >
      {selectable && <input type="checkbox" checked={selected ?? false} readOnly tabIndex={-1} className="shrink-0" />}
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${badgeClass}`}>
        {isTopThree ? '🏆' : standing.rank}
      </div>
      <div className="flex-1">
        <div className="text-fg">{standing.displayName}</div>
        <div className="text-xs text-on-surface-variant">
          {standing.breakdown.length} {startsCountLabel(standing.breakdown.length)}
          {selectable && (standing.userId ? ' · аккаунт' : ' · без аккаунта')}
        </div>
      </div>
      <div className="flex flex-col items-end">
        <span className="text-base font-semibold tabular-nums text-primary">{standing.totalPoints}</span>
        <span className="text-xs text-on-surface-variant">очков</span>
      </div>
    </button>
  )
}
