import { authRequest } from './client'
import { safeApiCall, safeApiCallUnit } from './safeApiCall'
import type { PlanTemplate, PlanTemplateRequest } from '../types/planTemplate'

/** Шаблоны недели (eSport `/diary/plan-templates`; без 409, удаление мягкое). */
export const planTemplateRepository = {
  getAll() {
    return safeApiCall(() => authRequest<PlanTemplate[]>('/diary/plan-templates'))
  },
  save(request: PlanTemplateRequest) {
    return safeApiCall(() =>
      authRequest<PlanTemplate[]>('/diary/plan-templates', { method: 'POST', body: JSON.stringify([request]) }),
    )
  },
  delete(id: number) {
    return safeApiCallUnit(() => authRequest(`/diary/plan-templates/${id}`, { method: 'DELETE' }))
  },
}
