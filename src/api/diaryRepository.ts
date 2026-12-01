import { authRequest } from './client'
import { safeApiCall, safeApiCallUnit } from './safeApiCall'
import type { TrainingCourse, Workout, WorkoutRequest } from '../types/workout'
import type { WorkoutImportResponse } from '../types/workoutImport'
import type { DeviceConnections } from '../types/deviceConnection'

export const diaryRepository = {
  getWorkouts() {
    return safeApiCall(() => authRequest<Workout[]>('/diary/workouts'))
  },

  saveWorkout(request: WorkoutRequest) {
    return safeApiCall(() =>
      authRequest<Workout[]>('/diary/workouts', { method: 'POST', body: JSON.stringify([request]) }),
    )
  },

  /**
   * Разбор файла FIT / GPX / TCX на сервере (этап 4а) — черновики, ничего не сохраняется. Ошибка разбора — код в
   * `message`: UNSUPPORTED_FORMAT / CORRUPTED / NO_TIME / NO_ACTIVITY / FILE_TOO_LARGE.
   */
  importFile(file: File) {
    const formData = new FormData()
    formData.append('file', file, file.name)
    return safeApiCall(() => authRequest<WorkoutImportResponse>('/diary/import', { method: 'POST', body: formData }))
  },

  deleteWorkout(id: number) {
    return safeApiCallUnit(() => authRequest(`/diary/workouts/${id}`, { method: 'DELETE' }))
  },

  /** «Часы и сервисы»: подключения и время согласия (без токенов). */
  getConnections() {
    return safeApiCall(() => authRequest<DeviceConnections>('/diary/connections'))
  },

  /** Отозвать согласие на данные с часов — сервер отключает все каналы, тренировки остаются. */
  revokeDeviceConsent() {
    return safeApiCallUnit(() => authRequest('/user/device-sync-consent', { method: 'DELETE' }))
  },

  /** Свои тренировочные дистанции азимута, включая удалённые (`isDeleted`). */
  getTrainingCourses() {
    return safeApiCall(() => authRequest<TrainingCourse[]>('/diary/training-courses'))
  },

  /** Своя тренировочная дистанция азимутной тренировки (и удалённая — для разбора старой тренировки). */
  getTrainingCourse(id: number) {
    return safeApiCall(() => authRequest<TrainingCourse>(`/diary/training-courses/${id}`))
  },
}
