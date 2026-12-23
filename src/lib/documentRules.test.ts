import { describe, expect, it } from 'vitest'
import { contactRequired, warehouseRequired } from './documentRules'

const items = [{ id: 'bbm', item_type: 'INVENTORY' as const }, { id: 'jasa', item_type: 'SERVICE' as const }]
const stock = [{ item_id: 'bbm' }]

describe('syarat isian dokumen', () => {
  it('mewajibkan pemasok/pelanggan pada faktur dan retur saja', () => {
    expect(contactRequired('PURCHASE_INVOICE')).toBe(true)
    expect(contactRequired('SALES_RETURN')).toBe(true)
    expect(contactRequired('PURCHASE_ORDER')).toBe(false)
  })

  it('mewajibkan gudang pada faktur langsung berisi barang persediaan', () => {
    expect(warehouseRequired('PURCHASE_INVOICE', '', stock, items)).toBe(true)
    expect(warehouseRequired('PURCHASE_INVOICE', 'PURCHASE_ORDER', stock, items)).toBe(true)
    expect(warehouseRequired('SALES_INVOICE', 'SALES_ORDER', stock, items)).toBe(true)
  })

  it('tidak meminta gudang bila stok sudah bergerak di dokumen hulu', () => {
    expect(warehouseRequired('PURCHASE_INVOICE', 'GOODS_RECEIPT', stock, items)).toBe(false)
    expect(warehouseRequired('SALES_INVOICE', 'DELIVERY', stock, items)).toBe(false)
  })

  it('tidak meminta gudang untuk jasa, aset tetap, atau baris tanpa barang', () => {
    expect(warehouseRequired('PURCHASE_INVOICE', '', [{ item_id: 'jasa' }, { item_id: '' }], items)).toBe(false)
    expect(warehouseRequired('PURCHASE_INVOICE', '', [{ item_id: 'bbm', asset_account_id: 'a1' }], items)).toBe(false)
  })

  it('selalu meminta gudang pada penerimaan dan pengiriman, tidak pada pesanan', () => {
    expect(warehouseRequired('GOODS_RECEIPT', '', [], items)).toBe(true)
    expect(warehouseRequired('DELIVERY', 'SALES_ORDER', stock, items)).toBe(true)
    expect(warehouseRequired('PURCHASE_ORDER', '', stock, items)).toBe(false)
  })
})
