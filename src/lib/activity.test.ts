import { describe, expect, it } from 'vitest'
import type { AuditLog } from '../types/operations'
import { activityAction, activityArea, activityFields, isDestructive } from './activity'

const log = (action: string, method = '', path = '', extra: Record<string, string> = {}) => ({
  id: '1', action, entity_type: path ? 'API_REQUEST' : 'JOURNAL_ENTRY', metadata: { ...(path && { method, path: `/api/v1/accounting${path}` }), ...extra },
}) as unknown as AuditLog

describe('kalimat log aktivitas', () => {
  it.each([
    ['API_CREATE', 'POST', '/bank-accounts', 'Menambahkan rekening bank'],
    ['API_CREATE', 'POST', '/accounts', 'Menambahkan akun'],
    ['API_UPDATE', 'POST', '/documents/9c/transition', 'Mengubah status dokumen'],
    ['API_UPDATE', 'POST', '/receivables/9c/payments', 'Mencatat pembayaran piutang'],
    ['API_DELETE', 'POST', '/cash-transactions/9c/void', 'Membatalkan transaksi kas'],
    ['API_UPDATE', 'POST', '/bank-accounts/9c/transactions/import', 'Mengimpor mutasi bank'],
    ['API_DELETE', 'DELETE', '/bank-accounts/9c/transactions', 'Menghapus mutasi bank'],
    ['API_UPDATE', 'POST', '/bank-transactions/9c/unmatch', 'Melepas pasangan mutasi bank'],
    ['API_UPDATE', 'POST', '/organization/members/9c/password-reset', 'Membuat tautan kata sandi baru'],
    ['API_CREATE', 'POST', '/item-brands', 'Menambahkan merek barang'],
    ['API_UPDATE', 'PUT', '/sesuatu-baru', 'Mengubah data'],
  ])('%s %s %s', (action, method, path, sentence) => {
    expect(activityAction(log(action, method, path))).toBe(sentence)
  })

  it('tidak menampilkan alamat API kepada pembaca', () => {
    const entry = log('API_CREATE', 'POST', '/contacts', { journal_number: 'JV-1' })
    expect(activityFields(entry)).toEqual([['Nomor jurnal', 'JV-1']])
    expect(activityArea(entry)).toBe('Kontak')
  })

  it('menandai pembatalan', () => {
    expect(isDestructive(log('API_DELETE', 'DELETE', '/documents/1'))).toBe(true)
    expect(isDestructive(log('API_CREATE', 'POST', '/documents'))).toBe(false)
  })
})
