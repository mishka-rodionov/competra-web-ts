import { authRequest } from './client'
import { safeApiCall, safeApiCallUnit } from './safeApiCall'
import type { TrainingCourse, Workout, WorkoutRequest } from '../types/workout'

export const diaryRepository = {
  getWorkouts() {
    return safeApiCall(() => authRequest<Workout[]>('/diary/workouts'))
  },

  saveWorkout(request: WorkoutRequest) {
    return safeApiCall(() =>
      authRequest<Workout[]>('/diary/workouts', { method: 'POST', body: JSON.stringify([request]) }),
    )
  },

  deleteWorkout(id: number) {
    return safeApiCallUnit(() => authRequest(`/diary/workouts/${id}`, { method: 'DELETE' }))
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
