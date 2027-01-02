/**
 * Инициалы для аватара без фото: «Иван», «Петров» → «ИП».
 *
 * Заполнено только одно поле — первые буквы двух его слов, а у одного слова одна буква. Знаки перед буквой
 * пропускаются, слово без букв и цифр не учитывается. Букв нет совсем — пустая строка, вместо инициалов рисуется
 * силуэт. То же правило в Android — `AvatarInitials.kt` в `:core:designsystem`.
 */
export function avatarInitials(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
): string {
  const first = initialsOfWords(firstName)
  const last = initialsOfWords(lastName)
  if (first.length > 0 && last.length > 0) return first[0] + last[0]
  return [...first, ...last].slice(0, 2).join('')
}

/** Первая буква или цифра каждого слова, заглавная. */
function initialsOfWords(name: string | null | undefined): string[] {
  return (name ?? '')
    .split(/\s+/)
    .map((word) => word.match(/[\p{L}\p{Nd}]/u)?.[0].toUpperCase())
    .filter((letter) => letter !== undefined)
}
