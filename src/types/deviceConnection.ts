/**
 * «Часы и сервисы» (`GET /api/diary/connections`, спека `watch-sync.md`, раздел 10.2). Состояние Health Connect
 * сообщает телефон; подключить его можно только в приложении.
 */
export interface DeviceConnection {
  /** HEALTH_CONNECT / POLAR. */
  provider: string
  /** ACTIVE / REVOKED / ERROR. */
  status: string
  lastSyncAt: number | null
  /** NO_PERMISSION / ROUTE_CONSENT / TOKEN_REVOKED / NETWORK / PARSE_ERROR. */
  lastError: string | null
  /** Для Health Connect — модель телефона. */
  deviceLabel: string | null
  skippedCount: number
  connectedAt: number
  updatedAt: number
}

export interface DeviceConnections {
  /** Согласие на данные с часов, Unix ms; нет — не давалось. */
  consentAt?: number | null
  connections: DeviceConnection[]
}
