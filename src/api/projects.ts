import { api } from './client'
import { notifyMasterChanged } from '../lib/refresh'
import type { ApiEnvelope } from '../types/accounting'
import type { Project, ProjectProfitabilityReport } from '../types/reports'

const data = async <T>(request: Promise<{ data: ApiEnvelope<T> }>) => (await request).data.data

/** Seperti `data`, tetapi memberi tahu tab lain bahwa data master berubah. */
const changed = async <T>(request: Promise<{ data: ApiEnvelope<T> }>) => {
  const value = await data<T>(request)
  notifyMasterChanged()
  return value
}

export type ProjectInput = {
  code: string
  name: string
  contact_id?: string | null
  start_date?: string
  end_date?: string
  contract_value?: string
  budget_cost?: string
  status?: string
  notes?: string
}

export const listProjects = (status = '') => data<Project[]>(api.get('/projects', { params: status ? { status } : undefined }))
export const getProject = (id: string) => data<Project>(api.get(`/projects/${id}`))
export const createProject = (input: ProjectInput) => changed<Project>(api.post('/projects', input))
export const updateProject = (id: string, input: ProjectInput) => changed<Project>(api.put(`/projects/${id}`, input))
export const getProjectProfitability = (filters: { project_id?: string; start_date?: string; end_date?: string }) =>
  data<ProjectProfitabilityReport>(api.get('/reports/projects/profitability', {
    params: Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
  }))
