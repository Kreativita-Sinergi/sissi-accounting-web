import { api } from './client'
import { notifyLedgerChanged, notifyMasterChanged } from '../lib/refresh'
import { downloadBlob } from '../lib/download'
import type { ApiEnvelope } from '../types/accounting'

export type TaxModules = { vat: boolean; withholding: boolean; fiscal: boolean }

export type VatDocument = {
  document_id: string
  number: string
  document_type: 'SALES_INVOICE' | 'SALES_RETURN' | 'PURCHASE_INVOICE' | 'PURCHASE_RETURN'
  document_date: string
  contact_name: string | null
  tax_identifier: string | null
  base_minor: number
  tax_minor: number
}

export type VatReport = {
  start_date: string
  end_date: string
  documents: VatDocument[]
  output_base_minor: number
  output_tax_minor: number
  input_base_minor: number
  input_tax_minor: number
  payable_minor: number
  ledger_output_minor: number
  ledger_input_minor: number
  output_account_label: string
  input_account_label: string
}

export type WithholdingDirection = 'WITHHELD' | 'CREDITED'
export type WithholdingType = 'PPH21' | 'PPH22' | 'PPH23' | 'PPH26' | 'PPH4_2' | 'PPH15'

export type WithholdingTax = {
  id: string
  direction: WithholdingDirection
  tax_type: WithholdingType
  is_final: boolean
  contact_id: string
  receivable_id: string | null
  payable_id: string | null
  counter_account_id: string | null
  transaction_date: string
  base_minor: number
  rate_basis_points: number
  amount_minor: number
  certificate_number: string | null
  tax_object_code: string | null
  description: string
  status: 'POSTED' | 'VOID'
}

export type WithholdingInput = {
  direction: WithholdingDirection
  tax_type: WithholdingType
  is_final: boolean
  contact_id: string
  receivable_id: string | null
  payable_id: string | null
  counter_account_id: string | null
  transaction_date: string
  base: string
  rate_basis_points: number
  amount: string
  certificate_number: string | null
  tax_object_code: string | null
  description: string
}

export type FiscalAdjustment = {
  id: string
  account_id: string | null
  direction: 'POSITIVE' | 'NEGATIVE'
  nature: 'PERMANENT' | 'TEMPORARY'
  amount_minor: number
  description: string
}

export type RateMode = 'ARTICLE_31E' | 'GENERAL' | 'MANUAL'

export type FiscalReport = {
  year: number
  start_date: string
  end_date: string
  rows: Array<{
    account_id: string
    account_code: string
    account_name: string
    account_type: string
    commercial_minor: number
    positive_minor: number
    negative_minor: number
    fiscal_minor: number
  }>
  adjustments: FiscalAdjustment[]
  gross_revenue_minor: number
  commercial_profit_minor: number
  positive_minor: number
  negative_minor: number
  fiscal_profit_minor: number
  loss_compensation_minor: number
  taxable_income_minor: number
  rate_mode: RateMode
  manual_rate_basis_points: number
  article_31e_eligible: boolean
  reduced_income_minor: number
  tax_due_minor: number
  withheld_credit_minor: number
  installment_minor: number
  other_credit_minor: number
  balance_minor: number
}

export type FiscalSettingsInput = {
  rate_mode: RateMode
  manual_rate_basis_points: number
  loss_compensation: string
  installment: string
  other_credit: string
}

export async function getTaxModules() {
  const { data } = await api.get<ApiEnvelope<TaxModules>>('/tax/modules')
  return data.data
}

export async function saveTaxModules(input: TaxModules) {
  const { data } = await api.put<ApiEnvelope<TaxModules>>('/tax/modules', input)
  // Menyalakan PPh Potong/Pungut membuat akun pajaknya di daftar akun.
  notifyMasterChanged()
  return data.data
}

export async function getVatReport(startDate: string, endDate: string) {
  const { data } = await api.get<ApiEnvelope<VatReport>>('/tax/vat', { params: { start_date: startDate, end_date: endDate } })
  return data.data
}

export async function listWithholdings(startDate: string, endDate: string) {
  const { data } = await api.get<ApiEnvelope<WithholdingTax[]>>('/tax/withholdings', { params: { start_date: startDate, end_date: endDate } })
  return data.data ?? []
}

export async function createWithholding(input: WithholdingInput) {
  const { data } = await api.post<ApiEnvelope<WithholdingTax>>('/tax/withholdings', input)
  notifyLedgerChanged()
  return data.data
}

export async function voidWithholding(id: string) {
  const { data } = await api.post<ApiEnvelope<WithholdingTax>>(`/tax/withholdings/${id}/void`, {})
  notifyLedgerChanged()
  return data.data
}

export async function getFiscalReport(year: number) {
  const { data } = await api.get<ApiEnvelope<FiscalReport>>(`/tax/fiscal/${year}`)
  return data.data
}

export async function saveFiscalSettings(year: number, input: FiscalSettingsInput) {
  const { data } = await api.put<ApiEnvelope<FiscalReport>>(`/tax/fiscal/${year}`, input)
  return data.data
}

export async function addFiscalAdjustment(year: number, input: Omit<FiscalAdjustment, 'id' | 'amount_minor'> & { amount: string }) {
  const { data } = await api.post<ApiEnvelope<FiscalReport>>(`/tax/fiscal/${year}/adjustments`, input)
  return data.data
}

export async function deleteFiscalAdjustment(id: string) {
  await api.delete(`/tax/fiscal-adjustments/${id}`)
}

export type TaxObject = { code: string; name: string; tax_type: WithholdingType; rate_basis_points: number }
export type CoretaxKind = 'vat' | 'withholding'

export type CoretaxRow = {
  id: string
  number: string
  date: string
  contact_name: string
  code: string
  base_minor: number
  tax_minor: number
  problems: string[]
  notes: string[]
  exported_at: string | null
}

export type CoretaxPreview = { company_problems: string[]; rows: CoretaxRow[] }

export async function listTaxObjects() {
  const { data } = await api.get<ApiEnvelope<TaxObject[]>>('/tax/objects')
  return data.data ?? []
}

export async function updateWithholding(id: string, input: { certificate_number: string | null; tax_object_code: string | null }) {
  const { data } = await api.patch<ApiEnvelope<WithholdingTax>>(`/tax/withholdings/${id}`, input)
  return data.data
}

export async function getCoretax(kind: CoretaxKind, startDate: string, endDate: string) {
  const { data } = await api.get<ApiEnvelope<CoretaxPreview>>(`/tax/coretax/${kind}`, { params: { start_date: startDate, end_date: endDate } })
  return data.data
}

export async function downloadCoretax(kind: CoretaxKind, startDate: string, endDate: string, ids: string[]) {
  const name = kind === 'vat' ? 'coretax-faktur-keluaran' : 'coretax-bukti-potong-bppu'
  await downloadBlob(() => api.post(`/tax/coretax/${kind}`, { start_date: startDate, end_date: endDate, ids }, { responseType: 'blob' }), `${name}-${startDate.slice(0, 7)}.xml`)
}
