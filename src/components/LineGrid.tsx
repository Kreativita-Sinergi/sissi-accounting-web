import { useMemo, useRef } from 'react'
import { AccountSelect } from './AccountSelect'
import { Icon } from './Icon'
import { MoneyInput } from './ui'
import { formatMoney, lineTotal } from '../lib/money'

export type DocumentLine = {
  source_line_id?: string
  source_unit_id?: string
  id: string
  item_id: string
  description: string
  quantity: string
  unit_price: string
  discount: string
  warehouse_id: string
  note: string
  /** Diisi = baris aset tetap: faktur mendebit akun ini, bukan beban. */
  asset_account_id?: string
}

export type LineOption = { value: string; label: string; code: string; unit: string }

export const emptyLine = (): DocumentLine => ({
  id: Math.random().toString(36).slice(2, 10),
  item_id: '', description: '', quantity: '1', unit_price: '0', discount: '0', warehouse_id: '', note: '',
})

/**
 * Grid rincian barang (§4.3): pencarian barang di atas menambah baris,
 * `Enter` membuat baris baru, `Ctrl+D` menduplikasi, dan baris dapat diseret.
 */
export function LineGrid({
  lines,
  onChange,
  items,
  warehouses,
  showWarehouse,
  showNote,
  assetAccounts,
}: {
  lines: DocumentLine[]
  onChange: (lines: DocumentLine[]) => void
  items: LineOption[]
  warehouses: Array<{ value: string; label: string }>
  showWarehouse: boolean
  showNote: boolean
  /** Hanya faktur pembelian: pilihan akun aset tetap per baris; null menyembunyikan kolom. */
  assetAccounts?: Array<{ value: string; label: string }> | null
}) {
  const dragged = useRef<number | null>(null)
  const itemOptions = useMemo(
    () => items.map((item) => ({ value: item.value, code: item.code, name: item.label, label: `${item.code} · ${item.label}` })),
    [items],
  )

  function update(index: number, patch: Partial<DocumentLine>) {
    onChange(lines.map((line, position) => position === index ? { ...line, ...patch } : line))
  }

  function addFromItem(itemId: string) {
    const option = items.find((candidate) => candidate.value === itemId)
    if (!option) return
    onChange([...lines, { ...emptyLine(), item_id: option.value, description: option.label }])
  }

  function keyboard(event: React.KeyboardEvent, index: number) {
    if (event.key === 'Enter') {
      event.preventDefault()
      onChange([...lines.slice(0, index + 1), emptyLine(), ...lines.slice(index + 1)])
      return
    }
    if (event.key.toLowerCase() === 'd' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      onChange([...lines.slice(0, index + 1), { ...lines[index], id: emptyLine().id }, ...lines.slice(index + 1)])
    }
  }

  function drop(target: number) {
    const source = dragged.current
    dragged.current = null
    if (source === null || source === target) return
    const next = [...lines]
    const [moved] = next.splice(source, 1)
    next.splice(target, 0, moved)
    onChange(next)
  }

  return (
    <div className="line-grid">
      <div className="line-picker">
        <strong>Rincian barang <b>*</b></strong>
        <AccountSelect
          actionMode
          className="line-picker-select is-end"
          options={itemOptions}
          placeholder="Cari barang atau jasa"
          ariaLabel="Cari atau pilih barang dan jasa"
          onChange={addFromItem}
        />
        <button type="button" onClick={() => onChange([...lines, emptyLine()])} title="Tambah baris kosong"><Icon name="plus" /> Baris</button>
      </div>

      <div className="table-wrap line-wrap">
        <table className="line-table">
          <thead>
            <tr>
              <th className="line-handle-head"><span className="sr-only">Urutan</span></th>
              <th style={{ minWidth: '240px' }}>Barang</th>
              <th className="number" style={{ width: '92px' }}>Kuantitas</th>
              <th style={{ width: '56px' }}>Satuan</th>
              <th className="number" style={{ width: '120px' }}>Harga satuan</th>
              <th className="number" style={{ width: '76px' }}>Diskon %</th>
              {showWarehouse && <th style={{ width: '132px' }}>Gudang</th>}
              {assetAccounts && <th style={{ width: '140px' }} title="Pilih akun aset agar baris ini dicatat sebagai aset tetap, bukan beban">Aset tetap</th>}
              {showNote && <th style={{ width: '130px' }}>Keterangan</th>}
              <th className="number" style={{ width: '112px' }}>Total</th>
              <th style={{ width: '34px' }}><span className="sr-only">Hapus</span></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => {
              const option = items.find((candidate) => candidate.value === line.item_id)
              return (
                <tr
                  key={line.id}
                  draggable
                  onDragStart={() => { dragged.current = index }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => drop(index)}
                >
                  <td className="line-handle" title="Seret untuk mengurutkan"><Icon name="more" /></td>
                  <td className="is-wide" data-label="Barang">
                    <select aria-label={`Barang baris ${index + 1}`} value={line.item_id} onChange={(event) => {
                      const picked = items.find((candidate) => candidate.value === event.target.value)
                      update(index, { item_id: event.target.value, description: picked?.label ?? line.description })
                    }}>
                      <option value="">Pilih barang (opsional)</option>
                      {items.map((item) => <option key={item.value} value={item.value}>{item.code} · {item.label}</option>)}
                    </select>
                    <input value={line.description} onChange={(event) => update(index, { description: event.target.value })} onKeyDown={(event) => keyboard(event, index)} placeholder="Nama barang atau jasa" aria-label={`Deskripsi baris ${index + 1}`} required />
                  </td>
                  <td data-label="Kuantitas"><input className="number" aria-label={`Kuantitas baris ${index + 1}`} value={line.quantity} inputMode="decimal" onChange={(event) => update(index, { quantity: event.target.value })} onKeyDown={(event) => keyboard(event, index)} /></td>
                  <td className="line-unit" data-label="Satuan">{option?.unit ?? '—'}</td>
                  <td data-label="Harga satuan"><MoneyInput className="number" aria-label={`Harga satuan baris ${index + 1}`} value={line.unit_price} onChange={(value) => update(index, { unit_price: value })} onKeyDown={(event) => keyboard(event, index)} /></td>
                  <td data-label="Diskon %"><input className="number" aria-label={`Diskon persen baris ${index + 1}`} value={line.discount} inputMode="decimal" onChange={(event) => update(index, { discount: event.target.value })} onKeyDown={(event) => keyboard(event, index)} /></td>
                  {showWarehouse && (
                    <td className="is-wide" data-label="Gudang">
                      <select aria-label={`Gudang baris ${index + 1}`} value={line.warehouse_id} onChange={(event) => update(index, { warehouse_id: event.target.value })}>
                        <option value="">Ikut dokumen</option>
                        {warehouses.map((warehouse) => <option key={warehouse.value} value={warehouse.value}>{warehouse.label}</option>)}
                      </select>
                    </td>
                  )}
                  {assetAccounts && (
                    <td className="is-wide" data-label="Aset tetap">
                      <AccountSelect
                        value={line.asset_account_id ?? ''}
                        onChange={(pickedId) => update(index, { asset_account_id: pickedId })}
                        options={assetAccounts}
                        emptyOptionLabel="Bukan aset"
                        placeholder="Bukan aset"
                        searchPlaceholder="Ketik kode atau nama akun aset…"
                        ariaLabel="Akun aset tetap"
                      />
                    </td>
                  )}
                  {showNote && <td className="is-wide" data-label="Keterangan"><input aria-label={`Keterangan baris ${index + 1}`} value={line.note} onChange={(event) => update(index, { note: event.target.value })} onKeyDown={(event) => keyboard(event, index)} /></td>}
                  <td className="number mono line-total" data-label="Total">{formatMoney(lineTotal(line))}</td>
                  <td className="line-remove-cell">
                    <button type="button" className="line-remove" onClick={() => onChange(lines.filter((_, position) => position !== index))} aria-label="Hapus baris" disabled={lines.length === 1}>
                      <Icon name="close" />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="line-hint">Enter menambah baris, Ctrl+D menyalin baris, dan ikon di kiri bisa diseret untuk mengurutkan.</p>
    </div>
  )
}
