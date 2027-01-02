/**
 * Проверка инициалов аватара (`src/lib/initials.ts`). Те же случаи — в Android-тесте `AvatarInitialsTest`.
 * Запуск: `pnpm check:initials`.
 */
import { avatarInitials } from '../src/lib/initials.ts'

const cases: [firstName: string | null, lastName: string | null, expected: string][] = [
  ['Иван', 'Петров', 'ИП'],
  ['ёлка', 'щукин', 'ЁЩ'],
  ['Анна Мария', 'Салтыкова-Щедрина', 'АС'],
  ['Мария', '', 'М'],
  [null, 'Петров', 'П'],
  ['Иван Петров', '', 'ИП'],
  [' ', 'Петров  Иван Сергеевич', 'ПИ'],
  ['  «Иван»', '-Петров', 'ИП'],
  [null, null, ''],
  ['', '   ', ''],
  ['—', '🙂', ''],
  ['-', 'Петров', 'П'],
]

let failed = 0
for (const [firstName, lastName, expected] of cases) {
  const actual = avatarInitials(firstName, lastName)
  if (actual !== expected) {
    failed++
    console.error(`✗ «${firstName}» «${lastName}»: ожидалось «${expected}», получилось «${actual}»`)
  }
}

if (failed > 0) {
  process.exit(1)
}
console.log(`✓ Инициалы: ${cases.length} случаев`)
