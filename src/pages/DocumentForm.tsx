import { useTaxModules } from '../lib/taxModules'
import { vatChoices, vatPercentOf } from '../lib/taxOptions'
import { useEffect, useState } from 'react'
import { createDocument, getDocument, listDocumentsPaged } from '../api/operations'
import { openDocumentPrint } from '../api/print'
import { AttachmentsModal } from '../components/Attachments'
import { JournalPeek } from '../components/JournalPeek'
import { ActionRail, DocumentShell, IconTabs, LookupField, type IconTab } from '../components/FormShell'
import { LineGrid, emptyLine, type DocumentLine } from '../components/LineGrid'
import { contactRequired, warehouseRequired } from '../lib/documentRules'
import { decimal, formatMoney, fromMinor, lineTotal } from '../lib/money'
import { messageOf } from '../components/Modal'
import { documentTypeLabel } from '../lib/labels'
import { useTabHandle } from '../store/tabs'
import type { Account, Contact } from '../types/accounting'
import type { BusinessDocument, Item, Unit, Warehouse } from '../types/operations'
import type { Project } from '../types/reports'
import { localToday as today } from '../lib/period'

const salesTypes = ['SALES_QUOTE', 'SALES_ORDER', 'DELIVERY', 'SALES_INVOICE', 'SALES_RETURN']
const purchaseTypes = ['PURCHASE_REQUISITION', 'PURCHASE_ORDER', 'GOODS_RECEIPT', 'PURCHASE_INVOICE', 'PURCHASE_RETURN']

/** Dokumen hulu yang lazim menjadi sumber "Ambil" untuk tiap jenis dokumen. */
const upstream: Record<string, string[]> = {
  SALES_ORDER: ['SALES_QUOTE'],
  DELIVERY: ['SALES_ORDER'],
  SALES_INVOICE: ['SALES_ORDER', 'DELIVERY'],
  SALES_RETURN: ['SALES_INVOICE'],
  PURCHASE_ORDER: ['PURCHASE_REQUISITION'],
  GOODS_RECEIPT: ['PURCHASE_ORDER'],
  PURCHASE_INVOICE: ['PURCHASE_ORDER', 'GOODS_RECEIPT'],
  PURCHASE_RETURN: ['PURCHASE_INVOICE'],
}

/** Dokumen hilir yang dapat diproses dari sebuah dokumen (tombol "Proses"). */
const downstream: Record<string, string[]> = {
  SALES_QUOTE: ['SALES_ORDER'],
  SALES_ORDER: ['DELIVERY', 'SALES_INVOICE'],
  DELIVERY: ['SALES_INVOICE'],
  SALES_INVOICE: ['SALES_RETURN'],
  PURCHASE_REQUISITION: ['PURCHASE_ORDER'],
  PURCHASE_ORDER: ['GOODS_RECEIPT', 'PURCHASE_INVOICE'],
  GOODS_RECEIPT: ['PURCHASE_INVOICE'],
  PURCHASE_INVOICE: ['PURCHASE_RETURN'],
}

const documentLabels: Record<string, string> = {
  SALES_QUOTE: 'Penawaran Penjualan', SALES_ORDER: 'Pesanan Penjualan', DELIVERY: 'Pengiriman Barang',
  SALES_INVOICE: 'Faktur Penjualan', SALES_RETURN: 'Retur Penjualan',
  PURCHASE_REQUISITION: 'Permintaan Pembelian', PURCHASE_ORDER: 'Pesanan Pembelian', GOODS_RECEIPT: 'Penerimaan Barang',
  PURCHASE_INVOICE: 'Faktur Pembelian', PURCHASE_RETURN: 'Retur Pembelian',
}


/**
 * Pola FORM TRANSAKSI (§4.3): header dokumen, ikon tab vertikal, grid rincian,
 * footer total berjenjang, dan rail aksi kanan yang selalu terlihat.
 */
export function DocumentForm({
  prefill, scale, accounts = [], items, units, warehouses, contacts, projects, onCancel, onSaved, onNotice, onProcess,
}: {
  /** Isian awal ketika form dibuka lewat tombol "Proses" dokumen hulu. */
  prefill?: { documentType: string; sourceId: string } | null
  /** Skala mata uang perusahaan; nilai minor unit dibagi 10^scale. */
  scale: number
  /** Akun aktif; faktur pembelian memakai akun aset tetap untuk baris aset. */
  accounts?: Account[]
  items: Item[]
  units: Unit[]
  warehouses: Warehouse[]
  contacts: Contact[]
  projects: Project[]
  onCancel: () => void
  onSaved: (document: BusinessDocument, again: boolean) => void
  onNotice: (message: string) => void
  onProcess: (source: BusinessDocument, downstreamType: string) => void
}) {
  const [panel, setPanel] = useState('lines')
  const [documentType, setDocumentType] = useState(prefill?.documentType ?? 'SALES_INVOICE')
  const [contactId, setContactId] = useState('')
  const [documentDate, setDocumentDate] = useState(today())
  const [dueDate, setDueDate] = useState('')
  const [autoNumber, setAutoNumber] = useState(true)
  const [number, setNumber] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [projectId, setProjectId] = useState('')
  const [currency, setCurrency] = useState('IDR')
  const [rateNumerator, setRateNumerator] = useState('16000')
  const [rateDenominator, setRateDenominator] = useState('1')
  const { modules } = useTaxModules()
  const [taxPercent, setTaxPercent] = useState('0')
  const [customVat, setCustomVat] = useState(false)
  const [documentDiscount, setDocumentDiscount] = useState('0')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<DocumentLine[]>([emptyLine()])
  // Dokumen hulu yang isinya disalin; server memakainya untuk tahu apakah
  // stok sudah keluar/masuk lewat Pengiriman atau Penerimaan Barang.
  const [sourceDocumentId, setSourceDocumentId] = useState(prefill?.sourceId ?? '')
  const [sourceType, setSourceType] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saved, setSaved] = useState<BusinessDocument | null>(null)
  const [sources, setSources] = useState<BusinessDocument[]>([])
  const [attachmentsOpen, setAttachmentsOpen] = useState(false)
  const [journalOpen, setJournalOpen] = useState(false)

  // Tab dokumen menampilkan nomor setelah tersimpan dan menandai perubahan.
  useTabHandle(dirty, saved ? `Dokumen ${saved.number}` : `${documentTypeLabel(documentType)} baru`)

  const isSales = salesTypes.includes(documentType)
  const partnerLabel = isSales ? 'Pelanggan' : 'Pemasok'
  const unitLabel = (id: string) => units.find((unit) => unit.id === id)?.code ?? '—'

  const itemOptions = items.filter((item) => item.is_active).map((item) => ({
    value: item.id, label: item.name, code: item.sku, unit: unitLabel(item.base_unit_id),
  }))
  // Sama dengan aturan server: akun aset buatan pengguna, bukan kas/bank/piutang/persediaan.
  const assetAccountOptions = documentType === 'PURCHASE_INVOICE'
    ? accounts.filter((account) => account.type === 'ASSET' && account.normal_balance === 'DEBIT' && !account.system_key && account.cash_flow_category !== 'CASH')
      .map((account) => ({ value: account.id, label: `${account.code} · ${account.name}` }))
    : null
  const warehouseOptions = warehouses.filter((warehouse) => warehouse.is_active).map((warehouse) => ({ value: warehouse.id, label: `${warehouse.code} · ${warehouse.name}` }))
  const contactOptions = contacts.filter((contact) => contact.is_active)
    .filter((contact) => contact.type === 'BOTH' || contact.type === (isSales ? 'CUSTOMER' : 'SUPPLIER'))
    .map((contact) => ({ value: contact.id, label: contact.name }))

  // Dokumen hulu diambil dari server per jenis, bukan dari daftar penuh di klien.
  useEffect(() => {
    const types = upstream[documentType] ?? []
    if (types.length === 0) { setSources([]); return }
    let cancelled = false
    void Promise.all(types.map((type) => listDocumentsPaged({ page: 1, size: 50, sort: 'date', order: 'desc', filters: { type } })))
      .then((pages) => { if (!cancelled) setSources(pages.flatMap((page) => page.rows ?? []).filter((document) => document.status !== 'CANCELLED')) })
      .catch(() => { if (!cancelled) setSources([]) })
    return () => { cancelled = true }
  }, [documentType])

  // Dokumen sumber dari tombol "Proses" langsung disalin saat form dibuka.
  useEffect(() => {
    if (!prefill?.sourceId) return
    let cancelled = false
    void getDocument(prefill.sourceId)
      .then((source) => { if (!cancelled) applySource(source) })
      .catch(() => onNotice('Dokumen sumber gagal dimuat; isi rincian secara manual.'))
    return () => { cancelled = true }
    // Hanya dijalankan sekali untuk dokumen sumber yang diminta.
     
  }, [prefill?.sourceId])

  const needsContact = contactRequired(documentType)
  const needsWarehouse = warehouseRequired(documentType, sourceType, lines, items)

  const subTotal = lines.reduce((total, line) => total + lineTotal(line), 0)
  const discountValue = subTotal * (decimal(documentDiscount) / 100)
  const base = subTotal - discountValue
  const taxValue = base * (decimal(taxPercent) / 100)
  const total = base + taxValue

  function touch<T>(setter: (value: T) => void) {
    return (value: T) => { setDirty(true); setter(value) }
  }

  /** Menyalin isi dokumen hulu ke form ini. */
  function applySource(source: BusinessDocument) {
    setSourceDocumentId(source.id)
    setSourceType(source.document_type)
    if (source.contact_id) setContactId(source.contact_id)
    if (source.warehouse_id) setWarehouseId(source.warehouse_id)
    if (source.currency_code) setCurrency(source.currency_code)
    const sourceLines = source.lines ?? []
    if (sourceLines.length === 0) {
      onNotice(`Dokumen ${source.number} tidak memiliki rincian baris untuk disalin.`)
      return
    }
    // PPN ikut dokumen sumbernya, supaya faktur dan retur tidak kehilangan pajak.
    const percent = vatPercentOf(sourceLines)
    setTaxPercent(percent)
    setCustomVat(!vatChoices.some((choice) => choice.value === percent))
    setLines(sourceLines.map((line) => ({
      ...emptyLine(),
      item_id: line.item_id ?? '',
      source_line_id: line.id,
      source_unit_id: line.unit_id ?? undefined,
      discount: String(Number(line.quantity) * line.unit_price_minor > 0 ? line.discount_minor / (Number(line.quantity) * line.unit_price_minor) * 100 : 0),
      description: line.description,
      // Server mengirim enam angka desimal ("50.000000"); tampilkan apa adanya: 50.
      quantity: String(Number(line.quantity)),
      unit_price: String(fromMinor(line.unit_price_minor, scale)),
    })))
    setDirty(true)
    onNotice(`Rincian dari ${source.number} berhasil diambil.`)
  }

  /** "Ambil": tarik dokumen hulu lengkap dengan barisnya dari server. */
  async function pull(id: string) {
    try {
      applySource(await getDocument(id))
    } catch {
      onNotice('Dokumen sebelumnya gagal diambil.')
    }
  }

  async function save(again: boolean) {
    const filled = lines.filter((line) => line.description.trim() !== '')
    if (filled.length === 0) { setError('Rincian barang wajib diisi minimal satu baris.'); setPanel('lines'); return }
    if (needsContact && !contactId) { setError(`${partnerLabel} wajib dipilih di bagian atas form. Belum ada di daftar? Buat dulu di menu ${isSales ? 'Penjualan → Pelanggan' : 'Pembelian → Pemasok'}; isian form ini tidak hilang.`); return }
    // Server memakai satu gudang per dokumen. Gudang yang hanya dipilih di baris
    // barang tetap dipakai selama seluruh baris menunjuk gudang yang sama.
    const lineWarehouses = [...new Set(filled.map((line) => line.warehouse_id).filter(Boolean))]
    const documentWarehouse = warehouseId || (lineWarehouses.length === 1 ? lineWarehouses[0] : '')
    if (needsWarehouse && !documentWarehouse) { setError('Gudang wajib dipilih di bagian atas form supaya stok tercatat di gudang yang benar. Belum punya gudang? Buat dulu di menu Persediaan → Gudang; isian form ini tidak hilang.'); return }
    setSaving(true)
    setError(null)
    try {
      const created = await createDocument({
        document_type: documentType,
        contact_id: contactId || null,
        project_id: projectId || null,
        currency_code: currency,
        exchange_rate_numerator: currency === 'IDR' ? 0 : Number(rateNumerator),
        exchange_rate_denominator: currency === 'IDR' ? 0 : Number(rateDenominator),
        warehouse_id: documentWarehouse || null,
        source_document_id: sourceDocumentId || null,
        document_date: documentDate,
        due_date: dueDate || null,
        number: autoNumber ? '' : number,
        notes,
        lines: filled.map((line) => {
          const item = items.find((candidate) => candidate.id === line.item_id)
          // Diskon dokumen dibagi ke tiap baris, lalu diskon & pajak dibulatkan
          // ke skala mata uang: server menolak pecahan di bawah skala (IDR = 0).
          const round = (value: number) => Number(value.toFixed(currency === 'IDR' ? scale : 2))
          const gross = decimal(line.quantity) * decimal(line.unit_price)
          const net = round(lineTotal(line) * (1 - decimal(documentDiscount) / 100))
          return {
            item_id: item?.id ?? null,
            asset_account_id: documentType === 'PURCHASE_INVOICE' && line.asset_account_id ? line.asset_account_id : null,
            unit_id: line.source_unit_id ?? item?.base_unit_id ?? null,
            source_line_id: line.source_line_id ?? null,
            warehouse_id: line.warehouse_id || documentWarehouse || null,
            description: line.description || line.note,
            quantity: line.quantity,
            unit_price: line.unit_price,
            discount: String(Math.max(0, round(gross - net))),
            tax: String(round(net * (decimal(taxPercent) / 100))),
          }
        }),
      })
      setDirty(false)
      setSaved(created)
      onSaved(created, again)
      if (again) {
        setSaved(null)
        setLines([emptyLine()])
        setSourceDocumentId('')
        setSourceType('')
        setContactId('')
        setNumber('')
        setNotes('')
      }
    } catch (saveError) {
      setError(messageOf(saveError, 'Dokumen gagal disimpan.'))
    } finally {
      setSaving(false)
    }
  }

  const panels: IconTab[] = [
    { key: 'lines', label: 'Rincian barang', icon: 'journal' },
    { key: 'info', label: 'Info lain', icon: 'empty' },
    { key: 'tax', label: 'Mata uang', icon: 'currency' },
  ]

  return (
    <DocumentShell
      label={saved?.number ?? ((!autoNumber && number) || `${documentTypeLabel(documentType)} baru`)}
      dirty={dirty}
      onBack={onCancel}
      rail={<ActionRail actions={[
        {
          icon: 'check', label: 'Simpan', primary: true, items: [
            { label: saved ? 'Tersimpan' : 'Simpan', onSelect: () => void save(false), disabled: (saving && 'Sedang menyimpan…') || (Boolean(saved) && 'Dokumen ini sudah tersimpan') },
            { label: 'Simpan & buat lagi', onSelect: () => void save(true), disabled: (saving && 'Sedang menyimpan…') || (Boolean(saved) && 'Dokumen ini sudah tersimpan') },
          ],
        },
        {
          icon: 'printer', label: 'Cetak', items: [
            { label: 'Cetak PDF', onSelect: () => { if (saved) void openDocumentPrint(saved.id, 'pdf') }, disabled: !saved && 'Tersedia setelah dokumen tersimpan' },
            { label: 'Pratinjau', onSelect: () => { if (saved) void openDocumentPrint(saved.id, 'html') }, disabled: !saved && 'Tersedia setelah dokumen tersimpan' },
          ],
        },
        {
          icon: 'upload', label: 'Lampiran', items: [
            { label: 'Kelola lampiran', onSelect: () => setAttachmentsOpen(true), disabled: !saved && 'Tersedia setelah dokumen tersimpan' },
          ],
        },
        {
          icon: 'journal', label: 'Proses', items: (downstream[documentType] ?? []).length === 0
            ? [{ label: 'Tidak ada langkah lanjutan', onSelect: () => undefined, disabled: 'Dokumen ini sudah tahap terakhir' }]
            : (downstream[documentType] ?? []).map((type) => ({
              label: `Proses ke ${documentLabels[type] ?? type}`,
              onSelect: () => { if (saved) onProcess(saved, type) },
              disabled: !saved && 'Simpan dokumen ini lebih dulu',
            })),
        },
        {
          icon: 'more', label: 'Lainnya', items: [
            { label: 'Kosongkan rincian', onSelect: () => { setLines([emptyLine()]); setDirty(true) } },
            { label: 'Lihat jurnal', onSelect: () => setJournalOpen(true), disabled: !saved && 'Tersedia setelah dokumen tersimpan' },
          ],
        },
      ]} />}
    >
      {error && <p className="modal-error">{error}</p>}

      <div className="doc-header">
        <div className="doc-header-row">
          <label className="doc-field">Jenis dokumen <b>*</b>
            <select value={documentType} onChange={(event) => touch(setDocumentType)(event.target.value)}>
              <optgroup label="Penjualan">{salesTypes.map((type) => <option key={type} value={type}>{documentLabels[type]}</option>)}</optgroup>
              <optgroup label="Pembelian">{purchaseTypes.map((type) => <option key={type} value={type}>{documentLabels[type]}</option>)}</optgroup>
            </select>
          </label>
          <LookupField label={partnerLabel} required={needsContact} value={contactId} options={contactOptions} onChange={touch(setContactId)} placeholder={`Cari/Pilih ${partnerLabel}…`} />
        </div>
        <div className="doc-header-row">
          <label className="doc-field">Tanggal <b>*</b><input type="date" value={documentDate} onChange={(event) => touch(setDocumentDate)(event.target.value)} /></label>
          <label className="doc-field">Nomor dokumen <b>*</b>
            <span className="flex items-center gap-1.5">
              <input aria-label="Nomor dokumen" value={autoNumber ? 'Otomatis' : number} onChange={(event) => touch(setNumber)(event.target.value)} disabled={autoNumber} placeholder="Ketik nomor" />
              <button type="button" className="field-toggle" onClick={() => touch(setAutoNumber)(!autoNumber)}>{autoNumber ? 'Isi sendiri' : 'Otomatis'}</button>
            </span>
          </label>
        </div>
        <div className="doc-header-row">
          <label className="doc-field">Ambil dari dokumen sebelumnya
            <select value="" onChange={(event) => { if (event.target.value) void pull(event.target.value) }} disabled={sources.length === 0}>
              <option value="">{sources.length === 0 ? 'Belum ada dokumennya' : 'Pilih dokumen'}</option>
              {sources.map((source) => <option key={source.id} value={source.id}>{source.number} · {documentLabels[source.document_type] ?? source.document_type}</option>)}
            </select>
          </label>
          <label className="doc-field">Gudang {needsWarehouse && <b>*</b>}
            <select value={warehouseId} onChange={(event) => touch(setWarehouseId)(event.target.value)}>
              <option value="">{needsWarehouse ? 'Pilih gudang' : 'Tanpa gudang'}</option>
              {warehouseOptions.map((warehouse) => <option key={warehouse.value} value={warehouse.value}>{warehouse.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="doc-panels">
        <IconTabs tabs={panels} active={panel} onChange={setPanel} />
        <div className="doc-panel">
          {panel === 'lines' && (
            <LineGrid
              lines={lines}
              onChange={(value) => { setDirty(true); setLines(value) }}
              items={itemOptions}
              warehouses={warehouseOptions}
              showWarehouse={warehouseOptions.length > 0}
              showNote
              assetAccounts={assetAccountOptions}
            />
          )}
          {panel === 'info' && (
            <div className="doc-grid">
              <label className="doc-field">Jatuh tempo<input type="date" value={dueDate} onChange={(event) => touch(setDueDate)(event.target.value)} /></label>
              <label className="doc-field">Proyek
                <select value={projectId} onChange={(event) => touch(setProjectId)(event.target.value)}>
                  <option value="">Tanpa proyek</option>
                  {projects.map((project) => <option key={project.id} value={project.id}>{project.code} · {project.name}</option>)}
                </select>
              </label>
              <label className="doc-field sm:col-span-2">Catatan<input value={notes} onChange={(event) => touch(setNotes)(event.target.value)} placeholder="Catatan internal atau syarat penyerahan" /></label>
            </div>
          )}
          {panel === 'tax' && (
            <div className="doc-grid">
              <label className="doc-field">Mata uang<input value={currency} maxLength={3} onChange={(event) => touch(setCurrency)(event.target.value.toUpperCase())} /></label>
              {currency !== 'IDR' && <>
                <label className="doc-field">Kurs (Rp per {currency})<input value={rateNumerator} inputMode="numeric" onChange={(event) => touch(setRateNumerator)(event.target.value)} /></label>
                <label className="doc-field">Per<input value={rateDenominator} inputMode="numeric" onChange={(event) => touch(setRateDenominator)(event.target.value)} /></label>
                <p className="modal-note sm:col-span-2">Nilai dokumen tetap dalam {currency}; jurnal diposting dalam rupiah memakai kurs ini.</p>
              </>}
            </div>
          )}
        </div>
      </div>

      <div className="totals-footer">
        <div className="totals-row"><span>Subtotal</span><span>{formatMoney(subTotal)}</span></div>
        <div className="totals-row">
          <span>Diskon dokumen (%)</span>
          <span className="flex items-center gap-2">
            <input aria-label="Diskon dokumen (%)" value={documentDiscount} inputMode="decimal" onChange={(event) => touch(setDocumentDiscount)(event.target.value)} />
            {formatMoney(discountValue)}
          </span>
        </div>
        <div className="totals-row"><span>DPP</span><span>{formatMoney(base)}</span></div>
        {(modules.vat || decimal(taxPercent) > 0) && (
          <div className="totals-row">
            <span className="flex items-center gap-2">
              <select aria-label="Tarif PPN" value={customVat ? 'custom' : taxPercent} onChange={(event) => { const custom = event.target.value === 'custom'; setCustomVat(custom); touch(setTaxPercent)(custom ? '' : event.target.value) }}>
                {vatChoices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
                <option value="custom">Tarif lain</option>
              </select>
              {customVat && <><input value={taxPercent} inputMode="decimal" aria-label="Tarif PPN (%)" onChange={(event) => touch(setTaxPercent)(event.target.value)} />%</>}
            </span>
            <span>{formatMoney(taxValue)}</span>
          </div>
        )}
        <div className="totals-row is-total"><span>Total</span><span>{currency === 'IDR' ? `Rp ${formatMoney(total)}` : `${currency} ${formatMoney(total, 2)}`}</span></div>
      </div>

      {saved && <>
        <AttachmentsModal
          open={attachmentsOpen}
          entityType="BUSINESS_DOCUMENT"
          entityId={saved.id}
          title={saved.number}
          onClose={() => setAttachmentsOpen(false)}
          onNotice={onNotice}
        />
        <JournalPeek open={journalOpen} documentId={saved.id} number={saved.number} scale={scale} onClose={() => setJournalOpen(false)} />
      </>}
    </DocumentShell>
  )
}
