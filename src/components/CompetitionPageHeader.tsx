import { BackButton } from './BackButton'

/** Шапка страницы внутри соревнования: крупно — что это за страница, мелко — название соревнования. */
export function CompetitionPageHeader({
  title,
  competitionTitle,
  onBack,
}: {
  title: string
  competitionTitle: string | undefined
  onBack: () => void
}) {
  return (
    <header className="flex items-center gap-1 border-b border-outline-variant px-1 py-1">
      <BackButton onClick={onBack} />
      <div className="min-w-0">
        <h1 className="truncate text-lg font-medium">{title}</h1>
        {competitionTitle && <p className="truncate text-sm text-on-surface-variant">{competitionTitle}</p>}
      </div>
    </header>
  )
}
