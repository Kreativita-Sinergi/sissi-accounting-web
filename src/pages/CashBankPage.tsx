import { useEffect, useState } from 'react'
import { amendCashTransaction, cashAccountHistory, createCashTransaction, getCashTransaction, listCashTransactionsPaged, voidCashTransaction } from '../api/operations'
import { listBankAccounts, listContacts } from '../api/accounting'
import { DateRange } from '../components/DateRange'
import { Badge, PageHeader } from '../components/ui'
import { ListView, type ListColumn } from '../components/ListView'
import { ConfirmDialog, Modal, messageOf, useConfirm } from '../components/Modal'
import { CashForm } from './CashForm'
import { isCashOrBankAccount } from '../lib/accounts'
import { useServerList } from '../lib/serverList'
import { usePersisted } from '../lib/persist'
import { formatDate, formatMinor } from '../lib/money'
import type { Account } from '../types/accounting'
import type { BankAccount, Contact } from '../types/accounting'
import type { CashHistoryRow, CashTransaction } from '../types/operations'
import { localToday as today, monthStart } from '../lib/period'

export type CashKind = 'RECEIPT' | 'PAYMENT' | 'TRANSFER'

const kindLabels: Record<CashKind, string> = {
  RECEIPT: 'Kas masuk',
  PAYMENT: 'Kas keluar',
  TRANSFER: 'Transfer kas & bank',
}
const createLabels: Record<CashKind, string> = { RECEIPT: 'Catat kas masuk', PAYMENT: 'Catat kas keluar', TRANSFER: 'Catat transfer' }


/**
 * Modul Kas & Bank (Accurate): daftar transaksi kas per jenis, form pencatatan
 * yang langsung berjurnal, pembatalan lewat jurnal pembalik, dan Histori Bank.
 */
export function CashBankPage({ kind, scale, accounts, onNotice }: {
  kind: CashKind | 'HISTORY'
  scale: number
  accounts: Account[]
  onNotice: (value: string) => void
}) {
  const [view, setView] = useState<'list' | 'form'>('list')
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [detail, setDetail] = useState<CashTransaction | null>(null)
  const [editing, setEditing] = useState<CashTransaction | null>(null)
  const [statusFilter, setStatusFilter] = usePersisted(`filter.cash.${kind}.status`, 'ALL')
  const cancellation = useConfirm<CashTransaction>()

  const transactionKind = kind === 'HISTORY' ? undefined : kind
  const label = kind === 'HISTORY' ? 'Histori Bank' : kindLabels[kind]

  const list = useServerList('cash', listCashTransactionsPaged, {
    defaultSort: 'date',
    defaultOrder: 'desc',
    filters: { kind: transactionKind ?? 'ALL', status: statusFilter },
  })

  useEffect(() => {
    void Promise.allSettled([listBankAccounts(), listContacts()]).then(([bank, contact]) => {
      if (bank.status === 'fulfilled') setBankAccounts(bank.value ?? [])
      if (contact.status === 'fulfilled') setContacts(contact.value ?? [])
    })
  }, [])

  // Akun kas/bank mencakup akun sistem CASH/BANK, rekening pada register bank,
  // akun berkategori arus kas CASH, serta sub-akun/akun bernama Kas atau Bank.
  const cashAccounts = accounts.filter((account) => isCashOrBankAccount(account, accounts, bankAccounts))

  const accountLabel = (id: string | null) => {
    const account = accounts.find((item) => item.id === id)
    return account ? `${account.code} · ${account.name}` : '—'
  }

  if (kind === 'HISTORY') {
    return <BankHistory accounts={cashAccounts.length > 0 ? cashAccounts : accounts.filter((account) => account.type === 'ASSET')} scale={scale} accountLabel={accountLabel} />
  }

  if (view === 'form') {
    return (
      <section>
        <CashForm
          key={editing?.id ?? 'new'}
          kind={kind}
          scale={scale}
          initial={editing ?? undefined}
          cashAccounts={cashAccounts}
          accounts={accounts.filter((account) => account.is_active)}
          contacts={contacts.filter((contact) => contact.is_active)}
          onCancel={() => { setEditing(null); setView('list') }}
          onNotice={onNotice}
          onSave={editing ? (input) => amendCashTransaction(editing.id, input) : createCashTransaction}
          onSaved={(saved, again) => {
            void list.reload()
            onNotice(editing
              ? `${editing.number} dibatalkan dan diganti ${saved.number}.`
              : `${label} ${saved.number} tersimpan.`)
            if (!again) { setEditing(null); setView('list') }
          }}
        />
      </section>
    )
  }

  // Baris daftar tidak membawa rincian akun, jadi transaksi lengkap diambil
  // dulu sebelum form ubah dibuka.
  async function openEditor(row: CashTransaction) {
    try {
      setEditing(await getCashTransaction(row.id))
      setView('form')
    } catch (cause) {
      onNotice(messageOf(cause, `Gagal membuka ${row.number}.`))
    }
  }

  const columns: Array<ListColumn<CashTransaction>> = [
    { sortable: true, key: 'number', header: 'Nomor', className: 'mono', width: '150px', cell: (row) => row.number },
    { sortable: true, key: 'date', header: 'Tanggal', width: '130px', cell: (row) => formatDate(row.transaction_date) },
    { key: 'account', header: kind === 'TRANSFER' ? 'Dari Rekening' : 'Akun Kas/Bank', cell: (row) => accountLabel(row.account_id) },
    ...(kind === 'TRANSFER' ? [{ key: 'destination', header: 'Ke Rekening', cell: (row: CashTransaction) => accountLabel(row.destination_account_id) }] : []),
    { key: 'memo', header: 'Keterangan', cell: (row) => row.memo || '—' },
    { sortable: true, key: 'total', header: 'Nilai', align: 'right', className: 'mono', width: '150px', cell: (row) => formatMinor(row.total_minor, scale) },
    ...(kind === 'TRANSFER' ? [{ key: 'fee', header: 'Biaya', align: 'right' as const, className: 'mono', width: '110px', cell: (row: CashTransaction) => formatMinor(row.fee_minor, scale) }] : []),
    { sortable: true, key: 'status', header: 'Status', width: '110px', cell: (row) => <Badge tone={row.status === 'POSTED' ? 'success' : 'neutral'}>{row.status === 'POSTED' ? 'Diposting' : 'Batal'}</Badge> },
  ]

  return (
    <section>
      <PageHeader
        title={label}
        description={kind === 'TRANSFER'
          ? 'Pindahkan uang antar rekening. Biaya transfer ikut tercatat.'
          : `Jurnal dibuat otomatis setiap kali ${label.toLowerCase()} disimpan.`}
      />
      <ListView
        storageKey={`cash-${kind}`}
        columns={columns}
        rows={list.rows}
        keyOf={(row) => row.id}
        loading={list.loading}
        server={list.server}
        search={list.search}
        onSearch={list.setSearch}
        searchPlaceholder="Cari nomor atau keterangan"
        onCreate={() => { setEditing(null); setView('form') }}
        createLabel={createLabels[kind]}
        createDisabled={cashAccounts.length === 0}
        createTitle={cashAccounts.length === 0 ? 'Buat akun kas atau bank dulu' : createLabels[kind]}
        onRefresh={() => void list.reload()}
        onPrint={() => window.print()}
        empty={list.error ?? `Belum ada ${label.toLowerCase()}.`}
        filters={[{
          key: 'status',
          label: 'Status',
          value: statusFilter,
          onChange: setStatusFilter,
          options: [{ value: 'ALL', label: 'Semua' }, { value: 'POSTED', label: 'Diposting' }, { value: 'VOID', label: 'Batal' }],
        }]}
        rowActions={[
          { label: 'Lihat rincian & jurnal', icon: 'journal', readOnly: true, onSelect: setDetail },
          {
            label: 'Ubah transaksi',
            icon: 'edit',
            onSelect: (row) => void openEditor(row),
            disabled: (row) => row.status === 'VOID' && 'Transaksi yang dibatalkan tidak dapat diubah',
          },
          {
            label: 'Batalkan transaksi',
            icon: 'trash',
            danger: true,
            onSelect: cancellation.open,
            disabled: (row) => row.status === 'VOID' && 'Transaksi ini sudah dibatalkan',
          },
        ]}
        onRowOpen={setDetail}
      />

      <CashDetail transaction={detail} scale={scale} accountLabel={accountLabel} onClose={() => setDetail(null)} />

      <ConfirmDialog
        open={cancellation.target !== null}
        tone="danger"
        title="Batalkan transaksi kas?"
        confirmLabel="Batalkan transaksi"
        busy={cancellation.busy}
        error={cancellation.error}
        onClose={cancellation.close}
        onConfirm={() => cancellation.run(async (row) => {
          await voidCashTransaction(row.id, `Pembatalan ${row.number}`)
          await list.reload()
          onNotice(`${row.number} dibatalkan.`)
        })}
        description={<>
          <strong>{cancellation.target?.number}</strong> akan ditandai batal dan nilainya dinolkan lewat jurnal pembatalan.
          Jurnal aslinya tetap tersimpan sebagai riwayat.
        </>}
      />
    </section>
  )
}

function CashDetail({ transaction, scale, accountLabel, onClose }: {
  transaction: CashTransaction | null
  scale: number
  accountLabel: (id: string | null) => string
  onClose: () => void
}) {
  const [full, setFull] = useState<CashTransaction | null>(null)

  // Baris daftar tidak membawa rincian, jadi detail diambil ulang saat dibuka.
  useEffect(() => {
    if (!transaction) { setFull(null); return }
    let cancelled = false
    setFull(transaction)
    void getCashTransaction(transaction.id)
      .then((value) => { if (!cancelled) setFull(value) })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [transaction])

  if (!transaction) return null
  const lines = full?.lines ?? []

  type JournalPreviewRow = { key: string; account: string; description: string; debitMinor: number; creditMinor: number }
  const journalRows: JournalPreviewRow[] = []
  if (transaction.kind === 'TRANSFER') {
    journalRows.push({
      key: 'transfer-in',
      account: accountLabel(transaction.destination_account_id),
      description: transaction.memo || 'Transfer masuk',
      debitMinor: transaction.total_minor,
      creditMinor: 0,
    })
    if (transaction.fee_minor > 0) {
      journalRows.push({
        key: 'transfer-fee',
        account: accountLabel(transaction.fee_account_id ?? null),
        description: 'Biaya transfer',
        debitMinor: transaction.fee_minor,
        creditMinor: 0,
      })
    }
    journalRows.push({
      key: 'transfer-out',
      account: accountLabel(transaction.account_id),
      description: transaction.memo || 'Transfer keluar',
      debitMinor: 0,
      creditMinor: transaction.total_minor + transaction.fee_minor,
    })
  } else if (transaction.kind === 'RECEIPT') {
    journalRows.push({
      key: 'cash-debit',
      account: accountLabel(transaction.account_id),
      description: transaction.memo || 'Penerimaan kas',
      debitMinor: transaction.total_minor,
      creditMinor: 0,
    })
    for (const line of lines) {
      journalRows.push({
        key: line.id,
        account: accountLabel(line.account_id),
        description: line.description,
        debitMinor: 0,
        creditMinor: line.amount_minor,
      })
    }
  } else {
    for (const line of lines) {
      journalRows.push({
        key: line.id,
        account: accountLabel(line.account_id),
        description: line.description,
        debitMinor: line.amount_minor,
        creditMinor: 0,
      })
    }
    journalRows.push({
      key: 'cash-credit',
      account: accountLabel(transaction.account_id),
      description: transaction.memo || 'Pengeluaran kas',
      debitMinor: 0,
      creditMinor: transaction.total_minor,
    })
  }
  const totalDebitMinor = journalRows.reduce((sum, row) => sum + row.debitMinor, 0)
  const totalCreditMinor = journalRows.reduce((sum, row) => sum + row.creditMinor, 0)

  return (
    <Modal
      open
      size="lg"
      title={transaction.number}
      description={`${formatDate(transaction.transaction_date)} · ${transaction.status === 'POSTED' ? 'sudah diposting ke buku besar' : 'dibatalkan lewat jurnal pembalik'}`}
      onClose={onClose}
    >
      <div className="doc-grid mb-4">
        <div><span className="lookup-label">{transaction.kind === 'TRANSFER' ? 'Dari rekening' : 'Akun kas/bank'}</span><strong className="block text-[13px]">{accountLabel(transaction.account_id)}</strong></div>
        {transaction.destination_account_id && <div><span className="lookup-label">Ke rekening</span><strong className="block text-[13px]">{accountLabel(transaction.destination_account_id)}</strong></div>}
        <div><span className="lookup-label">Nilai</span><strong className="block text-[13px] mono">{formatMinor(transaction.total_minor, scale)}</strong></div>
        {transaction.fee_minor > 0 && <div><span className="lookup-label">Biaya</span><strong className="block text-[13px] mono">{formatMinor(transaction.fee_minor, scale)}</strong></div>}
      </div>
      {transaction.memo && <p className="modal-note mb-4">{transaction.memo}</p>}
      {journalRows.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>#</th><th>Akun</th><th>Keterangan</th><th className="number">Debit</th><th className="number">Kredit</th></tr></thead>
            <tbody>
              {journalRows.map((row, index) => (
                <tr key={row.key}>
                  <td>{index + 1}</td>
                  <td>{row.account}</td>
                  <td>{row.description}</td>
                  <td className="number mono">{formatMinor(row.debitMinor, scale)}</td>
                  <td className="number mono">{formatMinor(row.creditMinor, scale)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan={3}>Total Jurnal</th>
                <th className="number mono">{formatMinor(totalDebitMinor, scale)}</th>
                <th className="number mono">{formatMinor(totalCreditMinor, scale)}</th>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Modal>
  )
}

function BankHistory({ accounts, scale, accountLabel }: {
  accounts: Account[]
  scale: number
  accountLabel: (id: string | null) => string
}) {
  const [accountId, setAccountId] = useState('')
  const [startDate, setStartDate] = useState(monthStart())
  const [endDate, setEndDate] = useState(today())
  const [rows, setRows] = useState<CashHistoryRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  useEffect(() => { if (!accountId && accounts.length > 0) setAccountId(accounts[0].id) }, [accounts, accountId])

  useEffect(() => {
    if (!accountId) return
    let cancelled = false
    setLoading(true)
    cashAccountHistory(accountId, startDate, endDate)
      .then((value) => { if (!cancelled) { setRows(value ?? []); setError(null) } })
      .catch((cause) => { if (!cancelled) setError(messageOf(cause, 'Histori rekening gagal dimuat.')) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [accountId, startDate, endDate])

  // Baris pertama membawa saldo berjalan, jadi saldo sebelum rentang bisa dihitung balik.
  const opening = rows.length > 0 ? rows[0].balance_minor - rows[0].debit_minor + rows[0].credit_minor : 0
  const visible = rows.filter((row) => `${row.journal_number} ${row.description}`.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <section>
      <PageHeader title="Histori bank" description="Uang masuk dan keluar setiap rekening, beserta saldonya." />
      {rows.length > 0 && !error && (
        <dl className="history-balance">
          <div><dt>Saldo awal</dt><dd className="mono">{formatMinor(opening, scale)}</dd></div>
          <div><dt>Masuk</dt><dd className="mono">{formatMinor(rows.reduce((sum, row) => sum + row.debit_minor, 0), scale)}</dd></div>
          <div><dt>Keluar</dt><dd className="mono">{formatMinor(rows.reduce((sum, row) => sum + row.credit_minor, 0), scale)}</dd></div>
          <div><dt>Saldo akhir</dt><dd className="mono">{formatMinor(rows[rows.length - 1].balance_minor, scale)}</dd></div>
        </dl>
      )}
      <ListView
        storageKey="cash-history"
        columns={[
          { key: 'date', header: 'Tanggal', width: '130px', cell: (row: CashHistoryRow) => formatDate(row.transaction_date) },
          { key: 'journal', header: 'Jurnal', className: 'mono', width: '190px', cell: (row: CashHistoryRow) => row.journal_number },
          { key: 'description', header: 'Keterangan', cell: (row: CashHistoryRow) => row.description },
          { key: 'debit', header: 'Masuk', align: 'right', className: 'mono', width: '130px', cell: (row: CashHistoryRow) => formatMinor(row.debit_minor, scale) },
          { key: 'credit', header: 'Keluar', align: 'right', className: 'mono', width: '130px', cell: (row: CashHistoryRow) => formatMinor(row.credit_minor, scale) },
          { key: 'balance', header: 'Saldo', align: 'right', className: 'mono', width: '150px', cell: (row: CashHistoryRow) => formatMinor(row.balance_minor, scale) },
        ]}
        rows={visible}
        keyOf={(row) => `${row.journal_id}-${row.journal_number}-${row.balance_minor}`}
        loading={loading}
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Cari nomor jurnal atau keterangan"
        empty={error ?? (accountId ? 'Tidak ada mutasi pada rentang tanggal ini.' : 'Pilih rekening kas atau bank lebih dulu.')}
        filters={[{
          key: 'account',
          label: 'Rekening',
          value: accountId,
          onChange: setAccountId,
          options: accounts.map((account) => ({ value: account.id, label: accountLabel(account.id) })),
        }]}
        extraToolbar={<DateRange start={startDate} end={endDate} onStart={setStartDate} onEnd={setEndDate} />}
      />
    </section>
  )
}
