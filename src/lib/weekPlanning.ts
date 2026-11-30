/**
 * Копирование недели и шаблоны недели — порт `domain/diary/plan/WeekPlanning.kt` из competra-android (спека
 * `training-plan-stages-3-4.md`, разделы 5.5–5.6). Клиентские операции над плановыми: результат уходит обычными
 * upsert'ами, нового API нет.
 */
import type { PlannedSession, PlannedSessionRequest } from '../types/plannedSession'
import type { PlanTemplate, TemplateSession } from '../types/planTemplate'
import { addDays, isoDayOfWeek, type LocalDate } from './diaryStats.ts'

export type WeekCopyMode = 'replace' | 'append'

/** Плановые недели [monday], которые копируются и заменяются: не удалённые и не старты Competra. */
export function copyableSessions(sessions: PlannedSession[], monday: LocalDate): PlannedSession[] {
  const sunday = addDays(monday, 6)
  return sessions.filter((s) => !s.isDeleted && !s.sourceCompetitionId && s.plannedDate >= monday && s.plannedDate <= sunday)
}

/** Новая плановая (без id, привязок, пропуска и связи с соревнованием). */
function newRequest(s: Omit<PlannedSession, 'id' | 'isDeleted' | 'updatedAt'>, plannedDate: LocalDate): PlannedSessionRequest {
  return {
    plannedSessionId: null,
    plannedDate,
    sportType: s.sportType,
    workoutType: s.workoutType,
    trainingKind: s.trainingKind,
    title: s.title,
    description: s.description,
    targetDurationSeconds: s.targetDurationSeconds,
    targetDistanceMeters: s.targetDistanceMeters,
    targetIntensityType: s.targetIntensityType,
    targetIntensityValue: s.targetIntensityValue,
    trainingCourseId: s.trainingCourseId,
    sortOrder: s.sortOrder,
    racePriority: s.workoutType === 'RACE' ? (s.racePriority ?? null) : null,
    skipReason: null,
    skipNote: null,
  }
}

/** Копия недели [from] на [to] (понедельники): новые плановые и удаляемые при «Заменить» (кроме выполненных). */
export function copyWeek(
  sessions: PlannedSession[],
  from: LocalDate,
  to: LocalDate,
  mode: WeekCopyMode,
  linkedPlanIds: Set<number>,
): { toCreate: PlannedSessionRequest[]; toDelete: PlannedSession[] } {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)
  return {
    toCreate: copyableSessions(sessions, from).map((s) => newRequest(s, addDays(s.plannedDate, days))),
    toDelete: mode === 'replace' ? copyableSessions(sessions, to).filter((s) => !linkedPlanIds.has(s.id)) : [],
  }
}

/** Шаблон из недели [monday] (старты Competra не входят). */
export function templateFromWeek(sessions: PlannedSession[], monday: LocalDate): TemplateSession[] {
  return copyableSessions(sessions, monday)
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || a.sortOrder - b.sortOrder)
    .map((s) => ({
      dayOfWeek: isoDayOfWeek(s.plannedDate),
      sortOrder: s.sortOrder,
      sportType: s.sportType,
      workoutType: s.workoutType,
      title: s.title,
      description: s.description,
      targetDurationSeconds: s.targetDurationSeconds,
      targetDistanceMeters: s.targetDistanceMeters,
      targetIntensityType: s.targetIntensityType,
      targetIntensityValue: s.targetIntensityValue,
    }))
}

export function templateVolumeSeconds(t: Pick<PlanTemplate, 'sessions'>): number {
  return t.sessions.reduce((sum, s) => sum + (s.targetDurationSeconds ?? 0), 0)
}

/** Масштаб под цель блока: `цель / объём шаблона`; без цели или объёма — 1. */
export function scaleFor(t: Pick<PlanTemplate, 'sessions'>, targetWeeklySeconds: number | null): number {
  const volume = templateVolumeSeconds(t)
  if (!targetWeeklySeconds || targetWeeklySeconds <= 0 || volume <= 0) return 1
  return targetWeeklySeconds / volume
}

/** Длительность с масштабом, до 5 минут (не меньше 5 минут). */
export function scaledDuration(seconds: number | null, scale: number): number | null {
  if (seconds == null) return null
  if (scale === 1) return seconds
  return Math.max(300, Math.round((seconds * scale) / 300) * 300)
}

/** Плановые недели [monday] из шаблона. */
export function sessionsFromTemplate(t: PlanTemplate, monday: LocalDate, scale = 1): PlannedSessionRequest[] {
  return t.sessions.map((s) => ({
    plannedSessionId: null,
    plannedDate: addDays(monday, s.dayOfWeek - 1),
    sportType: s.sportType,
    workoutType: s.workoutType,
    trainingKind: 'REGULAR',
    title: s.title,
    description: s.description,
    targetDurationSeconds: scaledDuration(s.targetDurationSeconds, scale),
    targetDistanceMeters: s.targetDistanceMeters,
    targetIntensityType: s.targetIntensityType,
    targetIntensityValue: s.targetIntensityValue,
    trainingCourseId: null,
    sortOrder: s.sortOrder ?? 0,
    racePriority: null,
    skipReason: null,
    skipNote: null,
  }))
}
