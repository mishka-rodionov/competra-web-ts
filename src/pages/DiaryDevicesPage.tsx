import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { diaryRepository } from '../api/diaryRepository'
import { useIsLoggedIn } from '../auth/useIsLoggedIn'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import { AuthFlow } from '../features/auth/AuthFlow'
import { useDeviceConnections, useWorkouts } from '../features/diary/hooks'
import type { DeviceConnection } from '../types/deviceConnection'

const WEEK_MS = 7 * 86_400_000

/** «12:40» сегодня, иначе «28 нояб., 12:40» (как на Android). */
function syncTime(ms: number): string {
  const date = new Date(ms)
  const time = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  if (date.toDateString() === new Date().toDateString()) return time
  return `${date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}, ${time}`
}

function workoutsWord(count: number): string {
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod100 >= 11 && mod100 <= 14) return 'тренировок'
  if (mod10 === 1) return 'тренировка'
  if (mod10 >= 2 && mod10 <= 4) return 'тренировки'
  return 'тренировок'
}

const ERROR_TEXT: Record<string, string> = {
  NO_PERMISSION: 'Нет разрешения в Health Connect — откройте «Часы и сервисы» в приложении',
  ROUTE_CONSENT: 'Маршрут ждёт согласия в приложении',
  NETWORK: 'Нет связи при синхронизации',
  PARSE_ERROR: 'Не удалось прочитать тренировки — попробуйте синхронизировать в приложении',
}

/**
 * «Часы и сервисы» (`/diary/devices`, спека `watch-sync.md`, раздел 4). Health Connect — только информация: подключают
 * его в приложении, состояние сообщает телефон. Polar и другие облака — «Скоро» (этапы И2–И3).
 */
export function DiaryDevicesPage() {
  const navigate = useNavigate()
  const isLoggedIn = useIsLoggedIn()
  const queryClient = useQueryClient()
  const { data, isLoading, isError, error } = useDeviceConnections()
  const { data: workouts } = useWorkouts()
  const [confirmRevoke, setConfirmRevoke] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  // «За неделю» — от момента открытия страницы.
  const [openedAt] = useState(() => Date.now())

  const healthConnect = data?.connections.find((c) => c.provider === 'HEALTH_CONNECT')
  const counts = useMemo(() => {
    const fromWatch = (workouts ?? []).filter((w) => w.source === 'HEALTH_CONNECT')
    const weekAgo = openedAt - WEEK_MS
    return { week: fromWatch.filter((w) => (w.startedAt ?? 0) >= weekAgo).length, total: fromWatch.length }
  }, [workouts, openedAt])

  async function revoke() {
    setConfirmRevoke(false)
    const result = await diaryRepository.revokeDeviceConsent()
    if (result.kind === 'error') {
      setMessage(result.message)
      return
    }
    setMessage('Согласие отозвано, подключения отключены. Полученные тренировки остались в дневнике.')
    await queryClient.invalidateQueries({ queryKey: ['deviceConnections'] })
  }

  if (!isLoggedIn) return <AuthFlow onLoginSuccess={() => {}} />
  if (isLoading) return <Loading />
  if (isError) return <ErrorMessage message={(error as Error).message} />

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <header className="flex items-center gap-2 border-b border-outline-variant px-2 py-3">
        <button type="button" onClick={() => navigate(-1)} aria-label="Назад" className="px-2 text-xl">
          ←
        </button>
        <h1 className="text-lg font-medium">Часы и сервисы</h1>
      </header>

      <div className="flex flex-col gap-4 px-4 py-4">
        <p className="text-sm text-on-surface-variant">
          Подключите часы один раз — тренировки будут сами появляться в дневнике, без файлов.
        </p>

        <HealthConnectCard connection={healthConnect} weekCount={counts.week} />

        <SoonCard title="Polar Flow" text="Тренировки с часов Polar напрямую — и без телефона. Скоро; пока — через Health Connect в приложении." />
        <SoonCard title="Suunto · Garmin · Coros" text="Скоро. Пока — через Health Connect в приложении или «Импорт из файла»." />

        {message && <p className="text-sm text-fg">{message}</p>}

        {data?.consentAt != null && (
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Данные с часов</h2>
            <p className="text-sm text-on-surface-variant">
              Согласие на получение тренировок, пульса и маршрутов дано {syncTime(data.consentAt)}. Их видите только вы.
              {counts.total > 0 && ` Получено с часов: ${counts.total} ${workoutsWord(counts.total)}.`}
            </p>
            <div>
              <button
                type="button"
                onClick={() => setConfirmRevoke(true)}
                className="rounded-md border border-outline px-3 py-1.5 text-sm text-fg"
              >
                Отозвать согласие
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">
              Удалить полученные тренировки разом можно в приложении: «Дневник» → «Часы и сервисы».
            </p>
          </section>
        )}
      </div>

      {confirmRevoke && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="flex max-w-sm flex-col gap-3 rounded-lg bg-surface p-5">
            <h2 className="text-base font-semibold">Отозвать согласие?</h2>
            <p className="text-sm text-fg">
              Все подключения часов и сервисов отключатся. Полученные тренировки останутся в дневнике. На телефоне
              Health Connect отключится при следующей синхронизации приложения.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmRevoke(false)} className="px-3 py-1.5 text-sm text-fg">
                Отмена
              </button>
              <button type="button" onClick={revoke} className="rounded-md bg-primary px-3 py-1.5 text-sm text-on-primary">
                Отозвать
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function HealthConnectCard({ connection, weekCount }: { connection: DeviceConnection | undefined; weekCount: number }) {
  return (
    <section className="flex flex-col gap-1 rounded-lg border border-outline-variant bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Health Connect</h2>
        <span className="rounded-full border border-outline px-2 py-0.5 text-xs">
          {connection ? (connection.status === 'ERROR' ? 'Ошибка' : 'Подключено') : 'Не подключено'}
        </span>
      </div>
      <p className="text-sm text-fg">Garmin, Polar, Samsung и другие через телефон</p>
      {connection ? (
        <>
          <p className="text-sm text-fg">
            Подключено на телефоне{connection.deviceLabel ? ` (${connection.deviceLabel})` : ''}
            {connection.lastSyncAt != null && `, последняя синхронизация ${syncTime(connection.lastSyncAt)}`}
            {` · за неделю ${weekCount} ${workoutsWord(weekCount)}`}
          </p>
          {connection.skippedCount > 0 && (
            <p className="text-xs text-on-surface-variant">Пропущено {connection.skippedCount}: записи без длительности</p>
          )}
          {connection.status === 'ERROR' && (
            <p className="text-sm text-error">{ERROR_TEXT[connection.lastError ?? ''] ?? 'Последняя синхронизация не удалась'}</p>
          )}
        </>
      ) : (
        <p className="text-sm text-on-surface-variant">
          Подключить Health Connect можно только в приложении Competra на Android: «Дневник» → значок часов → «Подключить».
        </p>
      )}
    </section>
  )
}

function SoonCard({ title, text }: { title: string; text: string }) {
  return (
    <section className="flex flex-col gap-1 rounded-lg border border-outline-variant p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-medium">{title}</h2>
        <span className="text-xs text-on-surface-variant">Скоро</span>
      </div>
      <p className="text-sm text-on-surface-variant">{text}</p>
    </section>
  )
}
