/** Стрелка «Назад» в шапке страницы. Область нажатия — 48×48 px. */
export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Назад" className="flex size-12 shrink-0 items-center justify-center text-xl">
      ←
    </button>
  )
}
