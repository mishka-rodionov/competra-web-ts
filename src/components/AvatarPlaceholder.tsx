import { avatarInitials } from '../lib/initials'

interface AvatarPlaceholderProps {
  firstName: string | null | undefined
  lastName: string | null | undefined
  /** Размер букв — зависит от размера аватара. */
  textClassName: string
}

/** Содержимое аватара без фото: инициалы, а если имени нет — силуэт. */
export function AvatarPlaceholder({ firstName, lastName, textClassName }: AvatarPlaceholderProps) {
  const initials = avatarInitials(firstName, lastName)
  return (
    <span
      className={`flex h-full w-full items-center justify-center text-on-surface-variant ${textClassName}`}
    >
      {initials || (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-3/5 w-3/5" aria-hidden="true">
          <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4Z" />
        </svg>
      )}
    </span>
  )
}
