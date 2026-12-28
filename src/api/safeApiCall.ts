import { DebugErrorReporter } from '../lib/debugErrorReporter'
import { HTTP_UNAUTHORIZED, UnauthorizedError, type ApiResult, type CommonModel } from './types'

const DEFAULT_ERROR_MESSAGE = 'Не удалось выполнить запрос. Попробуйте ещё раз'

/**
 * Оборачивает вызов API в ApiResult. Успех — только если status === 1 и result не пуст.
 * В отличие от Kotlin-версии, репортит сетевые ошибки в DebugErrorReporter здесь же
 * централизованно — конвенции CLAUDE.md о ручном report() в каждом catch-блоке это
 * покрывает для всех вызовов через этот хелпер; вручную репортить нужно только для
 * сетевых запросов в обход него (загрузка файлов и т.п.).
 */
export async function safeApiCall<T>(call: () => Promise<CommonModel<T>>): Promise<ApiResult<T>> {
  try {
    const response = await call()
    if (response.status === 1 && response.result != null) {
      return { kind: 'success', data: response.result }
    }
    const message = errorMessage(response)
    DebugErrorReporter.report(message)
    return { kind: 'error', message, code: response.errors?.[0]?.code }
  } catch (e) {
    return handleError(e)
  }
}

/** Для эндпоинтов, возвращающих {"status":1} без тела result. */
export async function safeApiCallUnit(call: () => Promise<CommonModel<unknown>>): Promise<ApiResult<void>> {
  try {
    const response = await call()
    if (response.status === 1) return { kind: 'success', data: undefined }
    const message = errorMessage(response)
    DebugErrorReporter.report(message)
    return { kind: 'error', message, code: response.errors?.[0]?.code }
  } catch (e) {
    return handleError(e)
  }
}

/**
 * Текст первой ошибки из CommonModel. Если сервер ответил без errors (или вообще не в
 * формате CommonModel — так раньше делал /user/verify_code с голым {"error": "..."}),
 * показываем понятную фразу вместо «Unknown error».
 */
function errorMessage(response: CommonModel<unknown>): string {
  return response.errors?.[0]?.message || DEFAULT_ERROR_MESSAGE
}

function handleError(e: unknown): { kind: 'error'; message: string; code?: number } {
  if (e instanceof UnauthorizedError) {
    return { kind: 'error', message: e.message, code: HTTP_UNAUTHORIZED }
  }
  const message = e instanceof Error ? e.message : DEFAULT_ERROR_MESSAGE
  // Пользователю — русский текст, в отладочный баннер — ещё и исходная причина.
  DebugErrorReporter.report(e instanceof Error && e.cause ? `${message} (${String(e.cause)})` : message)
  return { kind: 'error', message }
}
