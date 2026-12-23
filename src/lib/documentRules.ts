import type { Item } from '../types/operations'

/**
 * Syarat isian yang diperiksa server saat dokumen diselesaikan. Dokumen yang
 * sudah tersimpan tidak bisa diedit, jadi syarat yang sama diperiksa di form
 * sebelum disimpan — bukan baru ketahuan ketika jurnal hendak diposting.
 */

const needsContact = ['SALES_INVOICE', 'SALES_RETURN', 'PURCHASE_INVOICE', 'PURCHASE_RETURN']
const alwaysNeedsWarehouse = ['DELIVERY', 'GOODS_RECEIPT', 'PURCHASE_RETURN']
/** Faktur dari dokumen ini tidak menggerakkan stok lagi, jadi tidak butuh gudang. */
const stockMovedBy: Record<string, string> = { SALES_INVOICE: 'DELIVERY', PURCHASE_INVOICE: 'GOODS_RECEIPT' }

type RuleLine = { item_id: string; asset_account_id?: string }

export const contactRequired = (documentType: string) => needsContact.includes(documentType)

export function warehouseRequired(documentType: string, sourceType: string, lines: RuleLine[], items: Array<Pick<Item, 'id' | 'item_type'>>) {
  if (alwaysNeedsWarehouse.includes(documentType)) return true
  const mover = stockMovedBy[documentType]
  if (!mover || sourceType === mover) return false
  return lines.some((line) => !line.asset_account_id && items.some((item) => item.id === line.item_id && item.item_type === 'INVENTORY'))
}
