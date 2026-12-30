import { useCallback, useEffect, useMemo, useState } from 'react'
import { listContacts, listPayables, listReceivables } from '../api/accounting'
import { createWithholding, listTaxObjects, listWithholdings, updateWithholding, voidWithholding, type TaxObject, type WithholdingDirection, type WithholdingTax, type WithholdingType } from '../api/tax'
import { AccountSelect } from '../components/AccountSelect'
import { CoretaxExport } from '../components/CoretaxExport'
import { AddButton, DataTable, TablePanel, type Column } from '../components/DataTable'
import { FieldHint } from '../components/FieldHint'
import { Icon } from '../components/Icon'
import { ConfirmDialog, FormModal, messageOf, useConfirm } from '../components/Modal'
import { Badge, Button, MoneyInput, PageHeader } from '../components/ui'
import { toAccountOptions } from '../lib/accounts'
import { decimal, formatDate, formatMinor, formatMoney, fromMinor } from '../lib/money'
import { localToday, monthRange } from '../lib/period'
import { useWriteAccess } from '../lib/rbac'
import { useLedgerRefresh, useMasterRefresh } from '../lib/refresh'
import { withholdingLabel, withholdingTypes } from '../lib/taxOptions'
import type { Account, Contact, OpenItem } from '../types/accounting'

const percent = (basisPoints: number) => `${(basisPoints / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`
/** PPh 21 dan 26 memakai berkas Coretax lain yang kodenya tidak ada di daftar BPPU. */
const objectOptions = (objects: TaxObject[], type: WithholdingType) => objects.filter((object) => object.tax_type === type)
  .map((object) => ({ value: object.code, code: object.code, name: object.name, label: `${object.code} · ${percent(object.rate_basis_points)} · ${object.name}` }))
const closed = ['PAID', 'VOID', 'CANCELLED']

export function WithholdingPage({ accounts, scale, onNotice }: { accounts: Account[]; scale: number; onNotice: (value: string) => void }) {
  const [month, setMonth] = useState(() => monthRange().month)
  const [rows, setRows] = useState<WithholdingTax[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState<WithholdingDirection | null>(null)
  const [exporting, setExporting] = useState(false)
  const [editing, setEditing] = useState<WithholdingTax | null>(null)
  const [objects, setObjects] = useState<TaxObject[]>([])
  const { update } = useWriteAccess()
  const removal = useConfirm<WithholdingTax>()
  useEffect(() => { void listTaxObjects().then(setObjects).catch(() => setObjects([])) }, [])

  const load = useCallback(async () => {
    const { start, end } = monthRange(month)
    try { setRows(await listWithholdings(start, end)); setError(null) } catch (caught) { setRows([]); setError(messageOf(caught, 'Bukti potong belum bisa dimuat. Coba lagi.')) } finally { setLoading(false) }
  }, [month])
  const loadContacts = useCallback(() => { void listContacts().then((value) => setContacts(value ?? [])).catch(() => setContacts([])) }, [])
  useEffect(() => { void load() }, [load])
  useEffect(loadContacts, [loadContacts])
  useLedgerRefresh(() => void load())
  useMasterRefresh(loadContacts)

  const amount = (value: number) => formatMinor(value, scale)
  const names = useMemo(() => new Map(contacts.map((contact) => [contact.id, contact.name])), [contacts])
  const posted = rows.filter((row) => row.status === 'POSTED')
  const sum = (test: (row: WithholdingTax) => boolean) => posted.filter(test).reduce((total, row) => total + row.amount_minor, 0)

  const columns: Array<Column<WithholdingTax>> = [
    { header: 'Tanggal', cell: (row) => formatDate(row.transaction_date), sortValue: (row) => row.transaction_date },
    { header: 'Jenis', cell: (row) => <>{withholdingLabel(row.tax_type)}{row.is_final && ' final'}{row.tax_object_code && <small className="field-hint mono">{row.tax_object_code}</small>}</> },
    { header: 'Lawan transaksi', cell: (row) => names.get(row.contact_id) ?? '—' },
    { header: 'Nomor bukti potong', className: 'mono', cell: (row) => row.certificate_number || 'Belum ada' },
    { header: 'Dasar', align: 'right', className: 'mono', cell: (row) => amount(row.base_minor), sortValue: (row) => row.base_minor },
    { header: 'Tarif', align: 'right', cell: (row) => percent(row.rate_basis_points), sortValue: (row) => row.rate_basis_points },
    { header: 'PPh', align: 'right', className: 'mono', cell: (row) => amount(row.amount_minor), sortValue: (row) => row.amount_minor },
    { header: 'Status', cell: (row) => row.status === 'VOID' ? <Badge>Dibatalkan</Badge> : <Badge tone="success">Tercatat</Badge> },
  ]
  const actions = [{ label: 'Lengkapi bukti potong', icon: 'edit' as const, when: (row: WithholdingTax) => row.status === 'POSTED', onSelect: setEditing }, { label: 'Batalkan', icon: 'close' as const, danger: true, when: (row: WithholdingTax) => row.status === 'POSTED', onSelect: removal.open }]

  return (
    <section>
      <PageHeader title="PPh Potong/Pungut" description="Setiap bukti potong langsung mengurangi sisa tagihan fakturnya dan masuk ke jurnal." action={<label className="period-field">Masa pajak<input type="month" value={month} onChange={(event) => { if (event.target.value) setMonth(event.target.value) }} /></label>} />
      {error && <div className="notice is-error" role="alert"><Icon name="warning" /><div><p>{error}</p></div></div>}
      <dl className="panel figure-row">
        <div><dt>Harus Anda setor</dt><dd className="mono">{amount(sum((row) => row.direction === 'WITHHELD'))}</dd></div>
        <div><dt>Kredit pajak dari pelanggan</dt><dd className="mono">{amount(sum((row) => row.direction === 'CREDITED' && !row.is_final))}</dd></div>
        <div><dt>PPh final dipotong pelanggan</dt><dd className="mono">{amount(sum((row) => row.direction === 'CREDITED' && row.is_final))}</dd></div>
      </dl>
      <TablePanel title="Dipotong oleh Anda" description="PPh dari pembayaran ke pemasok, yang Anda setor ke negara" action={<>{update && <Button variant="secondary" icon="download" onClick={() => setExporting(true)}>Unduh file Coretax</Button>}<AddButton onClick={() => setAdding('WITHHELD')}>Potong pemasok</AddButton></>}>
        <DataTable columns={columns} rows={rows.filter((row) => row.direction === 'WITHHELD')} keyOf={(row) => row.id} loading={loading} rowActions={actions} emptyIcon="withholding" empty="Belum ada PPh yang Anda potong di masa ini." />
      </TablePanel>
      <TablePanel title="Dipotong pihak lain" description="PPh dari tagihan Anda yang dipotong pelanggan" action={<AddButton onClick={() => setAdding('CREDITED')}>Dipotong pelanggan</AddButton>}>
        <DataTable columns={columns} rows={rows.filter((row) => row.direction === 'CREDITED')} keyOf={(row) => row.id} loading={loading} rowActions={actions} emptyIcon="withholding" empty="Belum ada PPh yang dipotong pelanggan di masa ini." />
      </TablePanel>
      {adding && <WithholdingForm key={adding} direction={adding} objects={objects} accounts={accounts} contacts={contacts} scale={scale} onClose={() => setAdding(null)} onSaved={(date) => { setAdding(null); setMonth(date.slice(0, 7)); void load(); onNotice('Bukti potong dicatat dan sudah dijurnal.') }} />}
      {exporting && <CoretaxExport kind="withholding" month={month} scale={scale} onClose={() => setExporting(false)} onNotice={onNotice} />}
      {editing && <WithholdingDetailForm key={editing.id} row={editing} objects={objects} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); onNotice('Data bukti potong disimpan.') }} />}
      <ConfirmDialog
        open={removal.target !== null} tone="danger" title="Batalkan bukti potong?" confirmLabel="Batalkan bukti potong" busy={removal.busy} error={removal.error} onClose={removal.close}
        onConfirm={() => removal.run(async (row) => { await voidWithholding(row.id); await load(); onNotice('Bukti potong dibatalkan. Jurnal pembaliknya sudah dibuat.') })}
        description={<>PPh <strong>{removal.target && amount(removal.target.amount_minor)}</strong> akan dibalik jurnalnya dan sisa tagihan fakturnya kembali seperti semula.</>}
      />
    </section>
  )
}

/** Melengkapi nomor dan kode objek pajak tanpa menyentuh nilai dan jurnalnya. */
function WithholdingDetailForm({ row, objects, onClose, onSaved }: { row: WithholdingTax; objects: TaxObject[]; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState(row.tax_object_code ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const options = row.direction === 'WITHHELD' ? objectOptions(objects, row.tax_type) : []
  const object = objects.find((value) => value.code === code)

  async function submit(values: FormData) {
    setBusy(true); setError(null)
    try {
      await updateWithholding(row.id, { certificate_number: String(values.get('certificate') || '').trim() || null, tax_object_code: code || null })
      onSaved()
    } catch (caught) { setError(messageOf(caught)) } finally { setBusy(false) }
  }

  return (
    <FormModal open title="Lengkapi bukti potong" description="Nilai PPh dan jurnalnya tidak berubah." submitLabel="Simpan" busy={busy} error={error} onClose={onClose} onSubmit={submit}>
      {options.length > 0 && <div className="field"><span>Kode objek pajak</span>
        <AccountSelect value={code} onChange={setCode} options={options} emptyOptionLabel="Belum dipilih" placeholder="Pilih kode" searchPlaceholder="Ketik kode atau nama, misalnya jasa teknik" ariaLabel="Kode objek pajak" />
        {object && object.rate_basis_points !== row.rate_basis_points && <FieldHint tone="warning">Tarif kode ini {percent(object.rate_basis_points)}, sedangkan yang dicatat {percent(row.rate_basis_points)}.</FieldHint>}
      </div>}
      <label>Nomor bukti potong (opsional)<input name="certificate" className="mono" autoComplete="off" defaultValue={row.certificate_number ?? ''} /></label>
    </FormModal>
  )
}

function WithholdingForm({ direction, objects, accounts, contacts, scale, onClose, onSaved }: { direction: WithholdingDirection; objects: TaxObject[]; accounts: Account[]; contacts: Contact[]; scale: number; onClose: () => void; onSaved: (date: string) => void }) {
  const supplier = direction === 'WITHHELD'
  const [type, setType] = useState<WithholdingType>('PPH23')
  const [final, setFinal] = useState(false)
  const [rate, setRate] = useState('2')
  const [custom, setCustom] = useState(false)
  const [code, setCode] = useState('')
  const [contactId, setContactId] = useState('')
  const [target, setTarget] = useState('')
  const [counter, setCounter] = useState('')
  const [base, setBase] = useState('')
  const [typedAmount, setTypedAmount] = useState<string | null>(null)
  const [items, setItems] = useState<OpenItem[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { void (supplier ? listPayables() : listReceivables()).then((value) => setItems(value ?? [])).catch(() => setItems([])) }, [supplier])

  const option = withholdingTypes.find((value) => value.value === type)!
  // PER-11/PJ/2025 Pasal 129: 0,50 rupiah ke atas dibulatkan naik.
  const computed = Math.round(decimal(base) * decimal(rate) / 100)
  const amount = typedAmount ?? (computed > 0 ? String(computed) : '')
  const open = items.filter((item) => item.contact_id === contactId && item.outstanding_minor > 0 && !closed.includes(item.status))
  const invoice = open.find((item) => item.id === target)
  const people = contacts.filter((contact) => contact.is_active && (contact.type === 'BOTH' || contact.type === (supplier ? 'SUPPLIER' : 'CUSTOMER')))
  const locked = ['ACCOUNTS_RECEIVABLE', 'ACCOUNTS_PAYABLE']
  const direct = target === 'account'
  const exceeds = invoice && decimal(amount) > fromMinor(invoice.outstanding_minor, scale)

  const codes = supplier ? objectOptions(objects, type) : []
  const object = objects.find((value) => value.code === code)

  function chooseCode(next: string) {
    setCode(next)
    const found = objects.find((value) => value.code === next)
    if (!found) return
    setRate(String(found.rate_basis_points / 100)); setTypedAmount(null)
    setCustom(!option.rates.some((value) => value.basisPoints === found.rate_basis_points))
    setFinal(found.code.startsWith('28'))
  }

  function chooseType(next: WithholdingType) {
    setCode('')
    const found = withholdingTypes.find((value) => value.value === next)!
    setType(next); setFinal(found.final ?? false); setTypedAmount(null)
    setCustom(found.rates.length === 0); setRate(found.rates[0] ? String(found.rates[0].basisPoints / 100) : '')
  }

  async function submit(values: FormData) {
    if (!contactId) { setError(supplier ? 'Pilih pemasoknya.' : 'Pilih pelanggannya.'); return }
    if (!target) { setError('Pilih faktur yang dipotong, atau pilih "Tanpa faktur".'); return }
    if (direct && !counter) { setError('Pilih akun lawan untuk pemotongan tanpa faktur.'); return }
    const date = String(values.get('date'))
    setBusy(true); setError(null)
    try {
      await createWithholding({
        direction, tax_type: type, tax_object_code: code || null, is_final: final, contact_id: contactId,
        payable_id: supplier && !direct ? target : null, receivable_id: !supplier && !direct ? target : null, counter_account_id: direct ? counter : null,
        transaction_date: date, base, rate_basis_points: Math.round(decimal(rate) * 100), amount,
        certificate_number: String(values.get('certificate') || '').trim() || null, description: String(values.get('description') || '').trim(),
      })
      onSaved(date)
    } catch (caught) { setError(messageOf(caught)) } finally { setBusy(false) }
  }

  return (
    <FormModal open title={supplier ? 'Potong PPh pemasok' : 'PPh dipotong pelanggan'} description={supplier ? 'Utang ke pemasok berkurang, dan PPh-nya menjadi utang pajak yang Anda setor.' : final ? 'Piutang berkurang. PPh final menjadi beban karena tidak bisa dikreditkan.' : 'Piutang berkurang, dan PPh-nya menjadi kredit pajak akhir tahun.'} submitLabel="Catat bukti potong" busy={busy} error={error} onClose={onClose} onSubmit={submit}>
      <div className="form-row">
        <div className="field"><span>{supplier ? 'Pemasok' : 'Pelanggan'}</span>
          <AccountSelect value={contactId} onChange={(value) => { setContactId(value); setTarget('') }} options={people.map((contact) => ({ value: contact.id, label: contact.name }))} placeholder={people.length ? 'Pilih nama' : 'Belum ada kontak'} searchPlaceholder="Ketik nama…" ariaLabel={supplier ? 'Pemasok' : 'Pelanggan'} />
        </div>
        <label>Faktur yang dipotong
          <select value={target} disabled={!contactId} onChange={(event) => { setTarget(event.target.value); setTypedAmount(null) }}>
            <option value="" disabled>{contactId ? 'Pilih faktur' : `Pilih ${supplier ? 'pemasok' : 'pelanggan'} dulu`}</option>
            {open.map((item) => <option key={item.id} value={item.id}>{item.number} · sisa {formatMinor(item.outstanding_minor, scale)}</option>)}
            <option value="account">Tanpa faktur</option>
          </select>
        </label>
      </div>
      {direct && <div className="field"><span>Akun lawan</span>
        <AccountSelect value={counter} onChange={setCounter} options={toAccountOptions(accounts.filter((account) => !locked.includes(account.system_key ?? '')))} placeholder="Misalnya akun kas atau beban" ariaLabel="Akun lawan" />
        <FieldHint>{supplier ? 'Akun yang didebit, misalnya beban jasa.' : 'Akun yang dikredit, misalnya pendapatan.'}</FieldHint>
      </div>}
      <div className="form-row">
        <label>Jenis PPh<select value={type} onChange={(event) => chooseType(event.target.value as WithholdingType)}>{withholdingTypes.map((value) => <option key={value.value} value={value.value}>{value.label}</option>)}</select></label>
        {!custom
          ? <label>Tarif<select value={rate} onChange={(event) => { setTypedAmount(null); if (event.target.value === 'custom') { setCustom(true); setRate('') } else setRate(event.target.value) }}>{option.rates.map((value) => <option key={value.basisPoints} value={String(value.basisPoints / 100)}>{value.label}</option>)}<option value="custom">Tarif lain…</option></select></label>
          : <label>Tarif (%)<input value={rate} inputMode="decimal" required onChange={(event) => { setRate(event.target.value); setTypedAmount(null) }} /></label>}
      </div>
      {codes.length > 0 && <div className="field"><span>Kode objek pajak (opsional)</span>
        <AccountSelect value={code} onChange={chooseCode} options={codes} emptyOptionLabel="Belum dipilih" placeholder="Pilih kode" searchPlaceholder="Ketik kode atau nama, misalnya jasa teknik" ariaLabel="Kode objek pajak" />
        <FieldHint tone={object && object.rate_basis_points !== Math.round(decimal(rate) * 100) ? 'warning' : 'neutral'}>{object && object.rate_basis_points !== Math.round(decimal(rate) * 100) ? `Tarif kode ini ${percent(object.rate_basis_points)}, berbeda dari tarif yang dipilih.` : 'Diperlukan untuk file Coretax. Tarifnya terisi otomatis dan bisa dilengkapi nanti.'}</FieldHint>
      </div>}
      <div className="form-row">
        <label>Dasar pengenaan<MoneyInput value={base} required placeholder="Nilai sebelum PPN" onChange={(value) => { setBase(value); setTypedAmount(null) }} /></label>
        <label>PPh dipotong<MoneyInput value={amount} required onChange={setTypedAmount} />
          <FieldHint tone={exceeds ? 'error' : 'neutral'}>{exceeds ? `Melebihi sisa faktur ${formatMoney(fromMinor(invoice.outstanding_minor, scale), scale)}.` : 'Dihitung otomatis, boleh disesuaikan dengan bukti potong.'}</FieldHint>
        </label>
      </div>
      <div className="form-row">
        <label>Tanggal<input name="date" type="date" defaultValue={localToday()} required /></label>
        <label>Nomor bukti potong (opsional)<input name="certificate" className="mono" autoComplete="off" /></label>
      </div>
      <label>Keterangan (opsional)<input name="description" placeholder="Contoh: jasa konsultan September" /></label>
      <label className="check-row"><input type="checkbox" checked={final} onChange={(event) => setFinal(event.target.checked)} /><span>PPh final</span></label>
    </FormModal>
  )
}
