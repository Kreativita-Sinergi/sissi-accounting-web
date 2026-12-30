import { useEffect, useMemo, useState } from 'react'
import {
  allocateOpenItem, createContact, createExpense, createOpenItem, deleteContact,
  getAging, listBankAccounts, listContacts, listPayables, listReceivables, setContactActive, updateContact,
} from '../api/accounting'
import type { Account, AgingReport, BankAccount, Contact, OpenItem } from '../types/accounting'
import { Badge, Button, PageHeader, MoneyInput } from '../components/ui'
import { AddButton, DataTable, SearchInput, StatusPill, TablePanel, type Column } from '../components/DataTable'
import { FieldHint } from '../components/FieldHint'
import { ConfirmDialog, FormModal, messageOf, useConfirm } from '../components/Modal'
import { useLedgerRefresh, useMasterRefresh } from '../lib/refresh'
import { useCanWrite } from '../lib/rbac'
import { localToday as today } from '../lib/period'
import { formatDate, formatMinor, formatRate, fromMinor, rateToFraction } from '../lib/money'
import { contactTypeLabel, paymentStatusLabel } from '../lib/labels'

type OpenItemRow = OpenItem & { kind: 'receivables' | 'payables' }

export type OperationsFocus = 'receipt' | 'payment' | 'customer' | 'vendor' | 'aging'

/** Satu halaman per menu: judul, isi, dan tombolnya mengikuti menu yang dibuka. */
const pageCopy: Record<OperationsFocus, { title: string; description: string }> = {
  receipt: { title: 'Penerimaan pembayaran', description: 'Catat uang yang diterima dari pelanggan untuk faktur yang belum lunas.' },
  payment: { title: 'Pembayaran pembelian', description: 'Catat pembayaran ke pemasok untuk faktur yang belum lunas.' },
  customer: { title: 'Pelanggan', description: 'Data pelanggan yang dipakai di penawaran, pesanan, dan faktur penjualan.' },
  vendor: { title: 'Pemasok', description: 'Data pemasok yang dipakai di pesanan dan faktur pembelian.' },
  aging: { title: 'Piutang & utang', description: 'Tagihan yang belum lunas, dikelompokkan menurut umur jatuh temponya.' },
}
const agingBuckets = [
  ['current_minor', 'Belum jatuh tempo'], ['days_1_30_minor', '1–30 hari'], ['days_31_60_minor', '31–60 hari'],
  ['days_61_90_minor', '61–90 hari'], ['over_90_minor', 'Lebih dari 90 hari'],
] as const

export function OperationsPage({ focus, accounts, scale, onNotice }: { focus: OperationsFocus; accounts: Account[]; scale: number; onNotice: (value: string) => void }) {
  const money = (value: number) => formatMinor(value, scale)
  const contactsPage = focus === 'customer' || focus === 'vendor'
  const contactKind = focus === 'customer' || focus === 'receipt' ? 'CUSTOMER' : 'SUPPLIER'
  const contactWord = focus === 'customer' ? 'pelanggan' : focus === 'vendor' ? 'pemasok' : 'kontak'
  const canSettle = useCanWrite()
  const [banks, setBanks] = useState<BankAccount[]>([])
  const [paymentMethod, setPaymentMethod] = useState('CASH')
  const [paymentRequestId, setPaymentRequestId] = useState('')
  const [contacts, setContacts] = useState<Contact[]>([])
  const [receivables, setReceivables] = useState<OpenItem[]>([])
  const [payables, setPayables] = useState<OpenItem[]>([])
  const [aging, setAging] = useState<AgingReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [openItemFilter, setOpenItemFilter] = useState<'open' | 'paid' | 'all'>('open')

  const [contactEditor, setContactEditor] = useState<{ contact: Contact | null } | null>(null)
  const [expenseOpen, setExpenseOpen] = useState(false)
  const [openItemOpen, setOpenItemOpen] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [settling, setSettling] = useState<OpenItemRow | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const contactStatus = useConfirm<Contact>()
  const contactRemoval = useConfirm<Contact>()

  async function refresh() {
    // Peran yang tidak boleh melihat satu bagian tetap mendapat bagian lainnya.
    const [contactRows, receivableRows, payableRows, agingReport, bankRows] = await Promise.allSettled([
      listContacts(), listReceivables(), listPayables(), getAging(today()), listBankAccounts(),
    ])
    if (contactRows.status === 'fulfilled') setContacts(contactRows.value ?? [])
    if (receivableRows.status === 'fulfilled') setReceivables(receivableRows.value ?? [])
    if (payableRows.status === 'fulfilled') setPayables(payableRows.value ?? [])
    if (agingReport.status === 'fulfilled') setAging(agingReport.value)
    if (bankRows.status === 'fulfilled') setBanks((bankRows.value ?? []).filter((bank) => bank.is_active))
    const main = contactsPage ? contactRows : focus === 'payment' ? payableRows : receivableRows
    setLoadError(main.status === 'rejected' ? messageOf(main.reason, 'Data gagal dimuat.') : null)
    setLoading(false)
  }
  useEffect(() => { void refresh() }, [])

  // Faktur yang diselesaikan atau kontak yang dibuat di tab lain langsung
  // tampil di sini, tanpa menutup tab atau memuat ulang halaman.
  useLedgerRefresh(() => { void refresh().catch(() => undefined) })
  useMasterRefresh(() => { void refresh().catch(() => undefined) })

  /** save funnels every modal submit through one busy, error, and refresh path. */
  async function save(action: () => Promise<unknown>, success: string, done: () => void) {
    setSaving(true)
    setFormError(null)
    try {
      await action()
      await refresh()
      done()
      onNotice(success)
    } catch (error) {
      setFormError(messageOf(error))
    } finally {
      setSaving(false)
    }
  }

  const editingContact = contactEditor?.contact ?? null
  const expenseAccounts = accounts.filter((account) => account.type === 'EXPENSE' || account.type === 'OTHER_EXPENSE')
  const counterAccounts = accounts.filter((account) => ['REVENUE', 'ASSET', 'EXPENSE', 'COGS'].includes(account.type))
  const fxAccounts = accounts.filter((account) => ['OTHER_INCOME', 'OTHER_EXPENSE', 'REVENUE', 'EXPENSE'].includes(account.type))
  const activeContacts = contacts.filter((contact) => contact.is_active)
  const contactName = (id: string) => contacts.find((contact) => contact.id === id)?.name ?? '—'

  const openItems = useMemo<OpenItemRow[]>(() => {
    const rows: OpenItemRow[] = [
      ...(focus === 'payment' ? [] : receivables.map((item) => ({ ...item, kind: 'receivables' as const }))),
      ...(focus === 'receipt' ? [] : payables.map((item) => ({ ...item, kind: 'payables' as const }))),
    ]
    const filtered = openItemFilter === 'all' ? rows : rows.filter((row) => (row.status === 'PAID') === (openItemFilter === 'paid'))
    return filtered.sort((left, right) => right.issue_date.localeCompare(left.issue_date))
  }, [receivables, payables, openItemFilter, focus])

  const pageContacts = contacts.filter((contact) => contact.type === contactKind || contact.type === 'BOTH')
  const visibleContacts = useMemo(() => {
    const needle = search.trim().toLowerCase()
    const own = contacts.filter((contact) => contact.type === contactKind || contact.type === 'BOTH')
    if (!needle) return own
    return own.filter((contact) => `${contact.name} ${contact.email ?? ''} ${contact.phone ?? ''}`.toLowerCase().includes(needle))
  }, [contacts, search, contactKind])

  const contactColumns: Array<Column<Contact>> = [
    { header: 'Nama', cell: (contact) => <><strong>{contact.name}</strong>{contact.type === 'BOTH' && <small className="block">{contactTypeLabel(contact.type)}</small>}{contact.tax_identifier && <small className="block mono">{contact.tax_id_type} {contact.tax_identifier}</small>}</> },
    { header: 'Kontak', cell: (contact) => <>{contact.email ?? '—'}<small className="block">{contact.phone ?? 'Telepon belum diisi'}</small></> },
    { header: 'Status', cell: (contact) => <StatusPill active={contact.is_active} /> },
  ]

  const settleLabel = focus === 'receipt' ? 'Terima' : 'Bayar'
  function openSettlement(row: OpenItemRow) { setSettling(row); setPaymentMethod('CASH'); setPaymentRequestId(crypto.randomUUID()); setFormError(null) }

  const openItemColumns: Array<Column<OpenItemRow>> = [
    { header: 'Nomor', className: 'mono', cell: (row) => <>{row.number}{row.currency_code && <small className="block">{row.currency_code} {money(row.foreign_outstanding_minor ?? 0)}</small>}</> },
    ...(focus === 'aging' ? [{ header: 'Jenis', cell: (row: OpenItemRow) => <Badge tone={row.kind === 'receivables' ? 'info' : 'warning'}>{row.original_minor < 0 ? 'Kredit retur' : row.kind === 'receivables' ? 'Piutang' : 'Utang'}</Badge> }] : []),
    { header: focus === 'receipt' ? 'Pelanggan' : focus === 'payment' ? 'Pemasok' : 'Kontak', cell: (row) => contactName(row.contact_id) },
    { header: 'Keterangan', cell: (row) => <>{row.description}<small className="block">Terbit {formatDate(row.issue_date)}</small></> },
    { header: 'Jatuh tempo', width: '120px', cell: (row) => row.due_date ? <span className={row.status !== 'PAID' && row.due_date.slice(0, 10) < today() ? 'font-semibold text-red-700' : undefined}>{formatDate(row.due_date)}</span> : '—' },
    { header: 'Nilai', align: 'right', className: 'mono', cell: (row) => money(row.original_minor) },
    { header: 'Sisa', align: 'right', className: 'mono', cell: (row) => money(row.outstanding_minor) },
    { header: 'Status', cell: (row) => <Badge tone={row.status === 'PAID' ? 'success' : row.status === 'PARTIALLY_PAID' ? 'warning' : 'neutral'}>{paymentStatusLabel(row.status)}</Badge> },
    ...(canSettle && focus !== 'aging' ? [{ header: '', sortable: false, width: '96px', align: 'right' as const, cell: (row: OpenItemRow) => row.outstanding_minor > 0 && <Button variant="secondary" onClick={() => openSettlement(row)} aria-label={`${settleLabel} pembayaran ${row.number}`}>{settleLabel}</Button> }] : []),
  ]

  // Retur menghasilkan tagihan bernilai minus yang mengurangi sisa tagihan.
  const outstanding = openItems.reduce((sum, row) => sum + row.outstanding_minor, 0)
  const outstandingNote = focus === 'aging' || openItemFilter === 'paid' ? undefined
    : `Sisa ${money(outstanding)} setelah dikurangi retur.`

  return (
    <section>
      <PageHeader
        title={pageCopy[focus].title}
        description={pageCopy[focus].description}
        action={contactsPage
          ? <AddButton onClick={() => { setContactEditor({ contact: null }); setFormError(null) }}>Tambah {contactWord}</AddButton>
          : <div className="page-actions">
              {focus === 'payment' && <Button variant="secondary" icon="cashOut" onClick={() => { setExpenseOpen(true); setFormError(null) }} disabled={expenseAccounts.length === 0}>Catat beban tunai</Button>}
              <Button variant="secondary" icon="plus" onClick={() => { setOpenItemOpen(true); setFormError(null) }} disabled={activeContacts.length === 0 || counterAccounts.length === 0} title={activeContacts.length === 0 ? 'Buat pelanggan atau pemasok lebih dulu' : 'Untuk tagihan yang tidak lewat faktur'}>{focus === 'receipt' ? 'Tambah piutang' : focus === 'payment' ? 'Tambah utang' : 'Tambah piutang atau utang'}</Button>
            </div>}
      />

      {focus === 'aging' && aging && (
        <div className="panel mb-4.5 overflow-hidden"><div className="table-wrap"><table>
          <thead><tr><th>Umur</th>{agingBuckets.map(([key, label]) => <th key={key} className="number">{label}</th>)}<th className="number">Total</th></tr></thead>
          <tbody>{([['Piutang', aging.receivables], ['Utang', aging.payables]] as const).map(([label, bucket]) => <tr key={label}>
            <td><strong>{label}</strong></td>
            {agingBuckets.map(([key]) => <td key={key} className="number mono">{money(bucket[key])}</td>)}
            <td className="number mono"><strong>{money(agingBuckets.reduce((sum, [key]) => sum + bucket[key], 0))}</strong></td>
          </tr>)}</tbody>
        </table></div></div>
      )}

      {!contactsPage && <TablePanel
        title={focus === 'receipt' ? 'Tagihan ke pelanggan' : focus === 'payment' ? 'Tagihan dari pemasok' : 'Daftar tagihan'}
        description={outstandingNote}
        badge={`${openItems.length} tagihan`}
        className="!mt-0"
        toolbar={
          <div className="tabs !mb-0" role="group" aria-label="Saring status">
            {([['open', 'Belum lunas'], ['paid', 'Lunas'], ['all', 'Semua']] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={openItemFilter === value} className={openItemFilter === value ? 'active' : undefined} onClick={() => setOpenItemFilter(value)}>{label}</button>
            ))}
          </div>
        }
      >
        <DataTable
          columns={openItemColumns}
          rows={openItems}
          keyOf={(row) => `${row.kind}-${row.id}`}
          loading={loading}
          empty={loadError ?? (openItemFilter === 'open' ? 'Tidak ada tagihan yang belum lunas.' : 'Belum ada tagihan.')}
          rowActions={[
            {
              label: focus === 'receipt' ? 'Catat penerimaan' : 'Catat pembayaran',
              icon: 'check',
              onSelect: openSettlement,
              disabled: (row) => row.outstanding_minor <= 0 && 'Tidak ada sisa tagihan',
            },
          ]}
        />
      </TablePanel>}

      {contactsPage && <TablePanel
        title={`Daftar ${contactWord}`}
        badge={`${visibleContacts.length} ${contactWord}`}
        className="!mt-0"
        toolbar={<SearchInput value={search} onChange={setSearch} placeholder={`Cari nama, email, atau telepon ${contactWord}`} />}
      >
        <DataTable
          search={false}
          columns={contactColumns}
          rows={visibleContacts}
          keyOf={(contact) => contact.id}
          loading={loading}
          empty={loadError ?? (pageContacts.length === 0 ? `Belum ada ${contactWord}.` : `Tidak ada ${contactWord} yang cocok dengan pencarian.`)}
          rowActions={[
            { label: 'Ubah', icon: 'edit', onSelect: (contact) => { setContactEditor({ contact }); setFormError(null) } },
            { label: (contact) => contact.is_active ? 'Nonaktifkan' : 'Aktifkan', icon: 'power', onSelect: contactStatus.open },
            { label: 'Hapus permanen', icon: 'trash', danger: true, onSelect: contactRemoval.open, disabled: (contact) => contact.is_active && 'Nonaktifkan lebih dulu' },
          ]}
        />
      </TablePanel>}

      {/* ---- Contact modal ---- */}
      <FormModal
        open={contactEditor !== null}
        formKey={editingContact?.id ?? 'new-contact'}
        title={editingContact ? `Ubah ${editingContact.name}` : `Tambah ${contactWord}`}
        submitLabel={editingContact ? 'Simpan perubahan' : `Simpan ${contactWord}`}
        busy={saving}
        error={formError}
        onClose={() => setContactEditor(null)}
        onSubmit={(values) => save(
          () => {
            const input = {
              type: String(values.get('type')),
              name: String(values.get('name')),
              email: String(values.get('email') || '') || null,
              phone: String(values.get('phone') || '') || null,
              tax_identifier: String(values.get('tax_identifier') || '') || null,
              tax_id_type: String(values.get('tax_id_type')) as Contact['tax_id_type'],
              tax_branch_code: String(values.get('tax_branch_code') || '').trim() || null,
              address: String(values.get('address') || '').trim() || null,
            }
            return editingContact ? updateContact(editingContact.id, input) : createContact(input)
          },
          editingContact ? 'Data berhasil diperbarui.' : 'Data berhasil ditambahkan.',
          () => setContactEditor(null),
        )}
      >
        <div className="form-row">
          <label>Nama<input name="name" defaultValue={editingContact?.name} required /></label>
          <label>Tipe
            <select name="type" defaultValue={editingContact?.type ?? contactKind}>
              <option value="CUSTOMER">Pelanggan</option><option value="SUPPLIER">Pemasok</option><option value="BOTH">Pelanggan dan pemasok</option>
            </select>
          </label>
        </div>
        <div className="form-row">
          <label>Email<input type="email" name="email" defaultValue={editingContact?.email ?? ''} /></label>
          <label>Telepon<input name="phone" defaultValue={editingContact?.phone ?? ''} /></label>
        </div>
        <label>Alamat<input name="address" defaultValue={editingContact?.address ?? ''} /></label>
        <div className="form-row">
          <label>Identitas pajak
            <select name="tax_id_type" defaultValue={editingContact?.tax_id_type ?? 'NPWP'}><option value="NPWP">NPWP</option><option value="NIK">NIK (tanpa NPWP)</option></select>
          </label>
          <label>Nomor NPWP/NIK<input name="tax_identifier" className="mono" inputMode="numeric" defaultValue={editingContact?.tax_identifier ?? ''} /><FieldHint>16 angka, dipakai di faktur pajak dan bukti potong.</FieldHint></label>
          <label>Kode cabang (NITKU)<input name="tax_branch_code" className="mono" inputMode="numeric" pattern="[0-9]{6}" title="6 angka" placeholder="000000" defaultValue={editingContact?.tax_branch_code ?? ''} /><FieldHint>Kosongkan untuk kantor pusat.</FieldHint></label>
        </div>
      </FormModal>

      {/* ---- Expense modal ---- */}
      <FormModal
        open={expenseOpen}
        formKey="expense"
        size="sm"
        title="Catat beban tunai"
        description="Untuk pengeluaran kecil yang dibayar tunai. Jurnalnya langsung dibuat."
        submitLabel="Simpan beban"
        busy={saving}
        error={formError}
        onClose={() => setExpenseOpen(false)}
        onSubmit={(values) => save(
          () => createExpense({
            transaction_date: String(values.get('date')),
            description: String(values.get('description')),
            amount: String(values.get('amount')),
            payment_method: 'CASH',
            expense_account_id: String(values.get('account')),
          }),
          'Beban tercatat dan jurnalnya sudah dibuat.',
          () => setExpenseOpen(false),
        )}
      >
        <div className="form-row">
          <label>Tanggal<input name="date" type="date" defaultValue={today()} required /></label>
          <label>Nominal<MoneyInput name="amount" required /></label>
        </div>
        <label>Keterangan<input name="description" required /></label>
        <label>Akun beban
          <select name="account" required>{expenseAccounts.map((account) => <option value={account.id} key={account.id}>{account.code} · {account.name}</option>)}</select>
        </label>
      </FormModal>

      {/* ---- Open item modal ---- */}
      <FormModal
        open={openItemOpen}
        formKey="open-item"
        title={focus === 'receipt' ? 'Tambah piutang' : focus === 'payment' ? 'Tambah utang' : 'Tambah piutang atau utang'}
        description="Untuk tagihan yang tidak lewat faktur. Jurnalnya langsung dibuat ke akun lawan yang dipilih."
        submitLabel="Simpan tagihan"
        busy={saving}
        error={formError}
        onClose={() => setOpenItemOpen(false)}
        onSubmit={(values) => {
          const kind = String(values.get('kind')) as 'receivables' | 'payables'
          return save(
            () => createOpenItem(kind, {
              contact_id: String(values.get('contact_id')),
              issue_date: String(values.get('issue_date')),
              due_date: String(values.get('due_date')),
              description: String(values.get('description')),
              amount: String(values.get('amount')),
              counter_account_id: String(values.get('counter_account_id')),
            }),
            `${kind === 'receivables' ? 'Piutang' : 'Utang'} tercatat dan jurnalnya sudah dibuat.`,
            () => setOpenItemOpen(false),
          )
        }}
      >
        <div className="form-row">
          <label>Jenis<select name="kind" defaultValue={focus === 'payment' ? 'payables' : 'receivables'}><option value="receivables">Piutang pelanggan</option><option value="payables">Utang ke pemasok</option></select></label>
          <label>Kontak
            <select name="contact_id" required>
              <option value="">Pilih kontak</option>
              {activeContacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name} · {contactTypeLabel(contact.type)}</option>)}
            </select>
          </label>
        </div>
        <div className="form-row">
          <label>Tanggal terbit<input type="date" name="issue_date" defaultValue={today()} required /></label>
          <label>Jatuh tempo<input type="date" name="due_date" defaultValue={today()} required /></label>
          <label>Nominal<MoneyInput name="amount" required /></label>
        </div>
        <label>Keterangan<input name="description" required /></label>
        <label>Akun lawan
          <select name="counter_account_id" required>
            <option value="">Pilih akun</option>
            {counterAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
          </select>
        </label>
      </FormModal>

      {/* ---- Settlement modal ---- */}
      <FormModal
        open={settling !== null}
        formKey={settling?.id ?? 'settle'}
        title={`${settling?.kind === 'receivables' ? 'Penerimaan' : 'Pembayaran'} ${settling?.number ?? ''}`}
        description={settling ? `Sisa tagihan ${money(settling.outstanding_minor)}${settling.currency_code ? `, atau ${settling.currency_code} ${money(settling.foreign_outstanding_minor ?? 0)}` : ''}.` : undefined}
        submitLabel={settling?.kind === 'receivables' ? 'Simpan penerimaan' : 'Simpan pembayaran'}
        busy={saving}
        error={formError}
        onClose={() => setSettling(null)}
        onSubmit={(values) => {
          if (!settling) return
          const foreign = Boolean(settling.currency_code)
          // Kurs yang tidak diubah dikirim persis seperti di faktur, tanpa pembulatan.
          const typed = String(values.get('exchange_rate') || '')
          const original = { numerator: settling.exchange_rate_numerator ?? 1, denominator: settling.exchange_rate_denominator ?? 1 }
          const rate = typed === String(original.numerator / original.denominator) ? original : rateToFraction(typed)
          return save(
            () => allocateOpenItem(settling.kind, settling.id, {
              transaction_date: String(values.get('transaction_date')),
              amount: String(values.get('amount')),
              payment_method: String(values.get('payment_method')),
              request_id: paymentRequestId,
              bank_account_id: paymentMethod === 'BANK' ? String(values.get('bank_account_id') || '') || undefined : undefined,
              description: String(values.get('description') || `Pembayaran ${settling.number}`),
              ...(foreign ? {
                exchange_rate_numerator: rate.numerator,
                exchange_rate_denominator: rate.denominator,
                fx_gain_loss_account_id: String(values.get('fx_gain_loss_account_id')),
              } : {}),
            }),
            'Pembayaran tercatat dan sisa tagihannya sudah berkurang.',
            () => setSettling(null),
          )
        }}
      >
        <div className="form-row">
          <label>Tanggal<input type="date" name="transaction_date" defaultValue={today()} required /></label>
          <label>Nominal{settling?.currency_code ? ` (${settling.currency_code})` : ''}
            <MoneyInput name="amount" required
              defaultValue={settling ? String(fromMinor(settling.currency_code ? settling.foreign_outstanding_minor ?? 0 : settling.outstanding_minor, scale)) : ''} />
          </label>
          <label>{settling?.kind === 'payables' ? 'Dibayar dari' : 'Diterima di'}
            <select name="payment_method" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="CASH">Kas</option><option value="BANK">Bank</option><option value="QRIS">QRIS</option></select>
          </label>
        </div>
        {paymentMethod === 'BANK' && <label>Rekening bank<select name="bank_account_id" required defaultValue=""><option value="">Pilih rekening bank aktif</option>{banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.name} · {bank.account_number ?? 'tanpa nomor'}</option>)}</select>{banks.length === 0 && <small>Belum ada rekening aktif. Tambahkan di Kas & Bank → Akun Kas & Bank.</small>}</label>}
        {settling?.currency_code && (
          <>
            <div className="callout">
              <strong>Kurs faktur</strong>
              <span>1 {settling.currency_code} = Rp{formatRate(settling.exchange_rate_numerator ?? 1, settling.exchange_rate_denominator ?? 1)}. Bedanya dengan kurs pembayaran dicatat sebagai laba atau rugi selisih kurs.</span>
            </div>
            <div className="form-row">
              <label>Kurs pembayaran (Rp per 1 {settling.currency_code})<MoneyInput name="exchange_rate" required defaultValue={String((settling.exchange_rate_numerator ?? 1) / (settling.exchange_rate_denominator ?? 1))} /></label>
              <label>Akun selisih kurs
                <select name="fx_gain_loss_account_id" required>{fxAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select>
              </label>
            </div>
          </>
        )}
        <label>Keterangan<input name="description" placeholder={`Pembayaran ${settling?.number ?? ''}`} /></label>
      </FormModal>

      {/* ---- Confirm dialogs ---- */}
      <ConfirmDialog
        open={contactStatus.target !== null}
        title={contactStatus.target?.is_active ? 'Nonaktifkan kontak ini?' : 'Aktifkan kontak ini?'}
        confirmLabel={contactStatus.target?.is_active ? 'Nonaktifkan' : 'Aktifkan'}
        busy={contactStatus.busy}
        error={contactStatus.error}
        onClose={contactStatus.close}
        onConfirm={() => contactStatus.run((contact) => setContactActive(contact.id, !contact.is_active).then(refresh))}
        description={contactStatus.target?.is_active
          ? <>Kontak <strong>{contactStatus.target.name}</strong> tidak akan muncul saat membuat piutang, utang, atau dokumen baru. Riwayat transaksi tetap utuh.</>
          : <>Kontak <strong>{contactStatus.target?.name}</strong> kembali dapat dipilih pada transaksi baru.</>}
      />
      <ConfirmDialog
        open={contactRemoval.target !== null}
        tone="danger"
        title="Hapus kontak permanen?"
        confirmLabel="Hapus permanen"
        confirmationWord={contactRemoval.target?.name}
        confirmationHint={<>Ketik nama kontak <strong>{contactRemoval.target?.name}</strong> untuk konfirmasi</>}
        busy={contactRemoval.busy}
        error={contactRemoval.error}
        onClose={contactRemoval.close}
        onConfirm={() => contactRemoval.run((contact) => deleteContact(contact.id).then(refresh))}
        description={<>Kontak <strong>{contactRemoval.target?.name}</strong> akan dihapus permanen. Penghapusan ditolak jika kontak pernah dipakai piutang, utang, beban, pembelian, atau dokumen bisnis.</>}
      />
    </section>
  )
}
