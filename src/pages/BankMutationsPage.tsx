import { type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { listBankAccounts, listContacts } from '../api/accounting'
import { autoMatchBank, deleteBankTransactions, getBankSummary, listBankTransactions, listMatchCandidates, matchBankTransaction, recordBankTransactions, reconcileBank, unmatchBankTransaction } from '../api/bank'
import { AccountSelect } from '../components/AccountSelect'
import { Icon } from '../components/Icon'
import { ListView, type ListColumn } from '../components/ListView'
import { ConfirmDialog, FormModal, Modal, messageOf, useConfirm } from '../components/Modal'
import { SignedAmount, StatementUpload } from '../components/StatementUpload'
import { Badge, Button, EmptyState, MoneyInput, PageHeader } from '../components/ui'
import { toAccountOptions } from '../lib/accounts'
import { requestTab } from '../lib/menu'
import { formatDate, formatMinor } from '../lib/money'
import { localToday, monthRange } from '../lib/period'
import { usePersisted } from '../lib/persist'
import { useCanWrite } from '../lib/rbac'
import { useLedgerRefresh, useMasterRefresh } from '../lib/refresh'
import type { Account, BankAccount, Contact } from '../types/accounting'
import type { BankMatchCandidate, BankSummary, BankTransaction, BankTransactionStatus } from '../types/bank'

const statuses: Record<BankTransactionStatus, { label: string; tone: 'warning' | 'success' | 'neutral' }> = {
  UNMATCHED: { label: 'Belum cocok', tone: 'warning' },
  MATCHED: { label: 'Cocok', tone: 'success' },
  RECONCILED: { label: 'Selesai', tone: 'neutral' },
}
const RECORD_LIMIT = 200

/** Mutasi Bank: impor rekening koran, cocokkan dengan jurnal, lalu rekonsiliasi. */
export function BankMutationsPage({ accounts, scale, onNotice }: { accounts: Account[]; scale: number; onNotice: (value: string) => void }) {
  const [banks, setBanks] = useState<BankAccount[] | null>(null)
  const [contacts, setContacts] = useState<Contact[]>([])
  const [bankId, setBankId] = usePersisted('filter.mutations.bank', '')
  const [status, setStatus] = usePersisted<string>('filter.mutations.status', 'UNMATCHED')
  const [rows, setRows] = useState<BankTransaction[]>([])
  const [summary, setSummary] = useState<BankSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const [reconciling, setReconciling] = useState(false)
  const [matching, setMatching] = useState<BankTransaction | null>(null)
  const [recording, setRecording] = useState<BankTransaction[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const removal = useConfirm<BankTransaction[]>()
  const canUpdate = useCanWrite('update')
  const canDelete = useCanWrite('delete')
  const request = useRef(0)

  const bank = banks?.find((item) => item.id === bankId) ?? banks?.[0]
  const activeId = bank?.id

  const loadBanks = useCallback(() => {
    void Promise.allSettled([listBankAccounts(), listContacts()]).then(([bankList, contactList]) => {
      if (bankList.status === 'fulfilled') setBanks((bankList.value ?? []).filter((item) => item.is_active !== false))
      else { setBanks([]); setError(messageOf(bankList.reason, 'Rekening bank gagal dimuat.')) }
      if (contactList.status === 'fulfilled') setContacts((contactList.value ?? []).filter((item) => item.is_active))
    })
  }, [])
  useEffect(loadBanks, [loadBanks])
  useMasterRefresh(loadBanks)

  const reload = useCallback(async () => {
    if (!activeId) return
    // Jawaban rekening sebelumnya tidak boleh menimpa rekening yang baru dipilih.
    const current = ++request.current
    try {
      const [list, totals] = await Promise.all([listBankTransactions(activeId), getBankSummary(activeId, localToday())])
      if (current !== request.current) return
      setRows(list ?? [])
      setSummary(totals)
      setError(null)
      setSelected((ids) => ids.filter((id) => list?.some((row) => row.id === id && row.status === 'UNMATCHED')))
    } catch (cause) {
      if (current === request.current) setError(messageOf(cause, 'Mutasi bank gagal dimuat.'))
    } finally {
      if (current === request.current) setLoading(false)
    }
  }, [activeId])
  useEffect(() => { setLoading(true); setRows([]); setSummary(null); setSelected([]); void reload() }, [reload])
  useLedgerRefresh(() => void reload())

  const visible = useMemo(() => {
    const words = search.trim().toLowerCase()
    return rows.filter((row) => (status === 'ALL' || row.status === status)
      && (!words || `${row.description} ${row.reference ?? ''} ${row.matched_journal_number ?? ''} ${Math.abs(row.amount_minor / 10 ** scale)}`.toLowerCase().includes(words)))
  }, [rows, status, search, scale])
  const selectable = visible.filter((row) => row.status === 'UNMATCHED')
  // Baris yang tersaring keluar tidak ikut diproses diam-diam.
  const chosen = selectable.filter((row) => selected.includes(row.id))
  const allChosen = selectable.length > 0 && chosen.length === selectable.length

  async function act(work: () => Promise<string>) {
    setSaving(true); setFormError(null)
    try { onNotice(await work()); await reload(); return true }
    catch (cause) { setFormError(messageOf(cause)); return false }
    finally { setSaving(false) }
  }
  /** Aksi tanpa dialog: kegagalannya tampil sebagai pemberitahuan. */
  async function quick(work: () => Promise<string>) {
    setSaving(true)
    try { onNotice(await work()); await reload() }
    catch (cause) { onNotice(messageOf(cause)) }
    finally { setSaving(false) }
  }

  if (banks !== null && !bank) {
    return <section>
      <PageHeader title="Mutasi Bank" description="Unggah mutasi rekening dari internet banking, lalu cocokkan dengan pembukuan." />
      <div className="panel"><EmptyState icon="bank">{error ?? <>Tambahkan rekening bank dulu. <button type="button" className="link-button" onClick={() => requestTab('cash.account')}>Buka Akun Kas & Bank</button></>}</EmptyState></div>
    </section>
  }

  const columns: Array<ListColumn<BankTransaction>> = [
    ...(canUpdate || canDelete ? [{
      key: 'Pilih', width: '44px',
      header: <span onClick={(event: MouseEvent) => event.stopPropagation()}><input type="checkbox" aria-label="Pilih semua mutasi yang belum cocok" disabled={selectable.length === 0} checked={allChosen} onChange={() => setSelected(allChosen ? [] : selectable.map((row) => row.id))} /></span>,
      cell: (row: BankTransaction) => row.status === 'UNMATCHED' && <span onClick={(event) => event.stopPropagation()}><input type="checkbox" aria-label={`Pilih ${row.description}`} checked={selected.includes(row.id)} onChange={(event) => setSelected((ids) => event.target.checked ? [...ids, row.id] : ids.filter((id) => id !== row.id))} /></span>,
      sortValue: () => 0,
    }] : []),
    { key: 'date', header: 'Tanggal', className: 'max-sm:hidden', width: '120px', cell: (row) => formatDate(row.transaction_date), sortValue: (row) => row.transaction_date },
    { key: 'description', className: 'mutation-text', header: 'Keterangan', cell: (row) => <>{row.description}<SignedAmount value={row.amount_minor} scale={scale} date={row.transaction_date} /></>, sortValue: (row) => row.description },
    { key: 'reference', header: 'Referensi', optional: true, className: 'mono', cell: (row) => row.reference || '' },
    { key: 'in', header: 'Uang masuk', align: 'right', className: 'mono max-sm:hidden', width: '140px', cell: (row) => row.amount_minor > 0 ? formatMinor(row.amount_minor, scale) : '', sortValue: (row) => Math.max(row.amount_minor, 0) },
    { key: 'out', header: 'Uang keluar', align: 'right', className: 'mono max-sm:hidden', width: '140px', cell: (row) => row.amount_minor < 0 ? formatMinor(-row.amount_minor, scale) : '', sortValue: (row) => Math.max(-row.amount_minor, 0) },
    { key: 'journal', header: 'Jurnal', className: 'mono', width: '150px', cell: (row) => row.matched_journal_number ?? '' },
    { key: 'status', header: 'Status', width: '120px', cell: (row) => <Badge tone={statuses[row.status].tone}>{statuses[row.status].label}</Badge> },
  ]

  const inCount = recording?.filter((row) => row.amount_minor > 0).length ?? 0
  const outCount = (recording?.length ?? 0) - inCount

  return (
    <section>
      <PageHeader title="Mutasi Bank" description="Unggah mutasi rekening dari internet banking, lalu cocokkan dengan pembukuan." />

      {bank && <div className="history-balance">
        <label className="bank-picker">Rekening
          <select value={bank.id} onChange={(event) => setBankId(event.target.value)}>
            {banks?.map((item) => <option key={item.id} value={item.id}>{item.name}{item.account_number ? ` (${item.account_number})` : ''}</option>)}
          </select>
        </label>
        <dl><dt>Belum cocok</dt><dd>{summary?.unmatched ?? '…'}</dd></dl>
        <dl><dt>Mutasi terakhir</dt><dd>{summary ? summary.last_imported ? formatDate(summary.last_imported) : 'Belum ada' : '…'}</dd></dl>
        <dl><dt>Saldo buku hari ini</dt><dd className="mono">{summary ? formatMinor(summary.ledger_minor, scale) : '…'}</dd></dl>
      </div>}

      {chosen.length > 0 && <div className="selection-bar" role="status">
        <strong>{chosen.length} mutasi dipilih</strong>
        {canUpdate && <Button type="button" variant="secondary" disabled={saving || chosen.length > RECORD_LIMIT} title={chosen.length > RECORD_LIMIT ? `Maksimum ${RECORD_LIMIT} mutasi sekali catat` : undefined} onClick={() => { setFormError(null); setRecording(chosen) }}>Catat ke pembukuan</Button>}
        {canDelete && <Button type="button" variant="secondary" disabled={saving} onClick={() => removal.open(chosen)}>Hapus</Button>}
        <button type="button" className="link-button" onClick={() => setSelected([])}>Batal pilih</button>
        {chosen.length > RECORD_LIMIT && <span>Maksimum {RECORD_LIMIT} mutasi sekali catat.</span>}
      </div>}

      <ListView
        storageKey="bank-mutations"
        columns={columns}
        rows={visible}
        keyOf={(row) => row.id}
        loading={loading}
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Cari keterangan atau nominal"
        onRefresh={() => void reload()}
        emptyIcon="bank"
        empty={error ?? (rows.length === 0
          ? 'Belum ada mutasi. Unggah berkas CSV atau Excel dari internet banking.'
          : status === 'UNMATCHED' && !search ? 'Semua mutasi sudah cocok dengan pembukuan.' : 'Tidak ada mutasi yang sesuai.')}
        filters={[{
          key: 'status', label: 'Status', value: status, onChange: setStatus,
          options: [{ value: 'ALL', label: 'Semua' }, ...Object.entries(statuses).map(([value, item]) => ({ value, label: item.label }))],
        }]}
        extraToolbar={canUpdate && bank && <>
          <button type="button" className="tool-primary" onClick={() => setUploading(true)}><Icon name="upload" /> Unggah mutasi</button>
          {rows.length > 0 && <>
            <Button type="button" variant="secondary" disabled={saving || !summary?.unmatched} onClick={() => void quick(async () => {
              const { matched } = await autoMatchBank(bank.id)
              return matched > 0 ? `${matched} mutasi dicocokkan.` : 'Tidak ada pasangan yang pasti. Cocokkan satu per satu dari menu di baris mutasi.'
            })}>Cocokkan otomatis</Button>
            <Button type="button" variant="secondary" disabled={saving} onClick={() => { setFormError(null); setReconciling(true) }}>Rekonsiliasi</Button>
          </>}
        </>}
        onRowOpen={canUpdate ? (row) => { if (row.status === 'UNMATCHED') setMatching(row) } : undefined}
        rowActions={[
          { label: 'Cocokkan dengan jurnal', icon: 'check', when: (row) => row.status === 'UNMATCHED', onSelect: setMatching },
          { label: (row) => row.amount_minor > 0 ? 'Catat sebagai kas masuk' : 'Catat sebagai kas keluar', icon: 'plus', when: (row) => row.status === 'UNMATCHED', onSelect: (row) => { setFormError(null); setRecording([row]) } },
          {
            label: 'Lepas dari jurnal', icon: 'returned', when: (row) => row.status !== 'UNMATCHED',
            disabled: (row) => row.status === 'RECONCILED' && 'Periodenya sudah selesai direkonsiliasi',
            onSelect: (row) => void quick(async () => { await unmatchBankTransaction(row.id); return 'Mutasi dilepas. Jurnalnya tidak berubah.' }),
          },
          { label: 'Hapus mutasi', icon: 'trash', danger: true, when: (row) => row.status === 'UNMATCHED', onSelect: (row) => removal.open([row]) },
        ]}
      />

      {uploading && bank && <StatementUpload bank={bank} scale={scale} onClose={() => setUploading(false)} onImported={(message) => { setUploading(false); onNotice(message); void reload() }} />}

      {matching && <MatchDialog
        transaction={matching}
        scale={scale}
        onClose={() => setMatching(null)}
        onRecord={() => { setFormError(null); setRecording([matching]); setMatching(null) }}
        onMatched={(number) => { setMatching(null); onNotice(`Mutasi dicocokkan dengan ${number}.`); void reload() }}
      />}

      <FormModal
        open={recording !== null}
        formKey={recording?.map((row) => row.id).join() ?? 'record'}
        size="sm"
        title={recording?.length === 1 ? (inCount ? 'Catat kas masuk' : 'Catat kas keluar') : `Catat ${recording?.length ?? 0} mutasi`}
        description={recording?.length === 1
          ? `${formatDate(recording[0].transaction_date)}, ${formatMinor(Math.abs(recording[0].amount_minor), scale)}. ${recording[0].description}`
          : `${[inCount && `${inCount} uang masuk`, outCount && `${outCount} uang keluar`].filter(Boolean).join(' dan ')}. Semuanya memakai akun yang sama.`}
        submitLabel="Catat dan cocokkan"
        busy={saving}
        error={formError}
        onClose={() => setRecording(null)}
        onSubmit={async (values) => {
          const accountId = String(values.get('account_id') ?? '')
          if (!accountId) { setFormError('Pilih akunnya dulu.'); return }
          const done = await act(async () => {
            const saved = await recordBankTransactions(bank!.id, { transaction_ids: recording!.map((row) => row.id), account_id: accountId, contact_id: String(values.get('contact_id') ?? '') || null, description: String(values.get('description') ?? '') })
            return `${saved.length} mutasi dicatat dan langsung cocok.`
          })
          if (done) setRecording(null)
        }}
      >
        <div className="field"><span>{outCount === 0 ? 'Uang ini berasal dari' : inCount === 0 ? 'Uang ini dipakai untuk' : 'Akun'}</span>
          <AccountSelect name="account_id" required options={toAccountOptions(accounts.filter((account) => account.id !== bank?.account_id))} ariaLabel="Akun lawan" />
        </div>
        <div className="field"><span>Kontak (opsional)</span>
          <AccountSelect name="contact_id" options={contacts.map((contact) => ({ value: contact.id, label: contact.name }))} emptyOptionLabel="Tanpa kontak" placeholder="Pilih kontak" searchPlaceholder="Ketik nama kontak…" ariaLabel="Kontak" />
        </div>
        <label>Keterangan<input name="description" maxLength={500} placeholder="Kosongkan untuk memakai keterangan bank" /></label>
        <p className="field-hint">Untuk pelunasan faktur atau pindah dana antar rekening, catat dulu di menunya, lalu pilih “Cocokkan dengan jurnal”.</p>
      </FormModal>

      {reconciling && bank && <ReconcileDialog bank={bank} rows={rows} scale={scale} onClose={() => setReconciling(false)} onDone={(message) => { setReconciling(false); onNotice(message); void reload() }} />}

      <ConfirmDialog
        open={removal.target !== null}
        tone="danger"
        title={removal.target?.length === 1 ? 'Hapus mutasi ini?' : `Hapus ${removal.target?.length ?? 0} mutasi?`}
        confirmLabel="Hapus"
        busy={removal.busy}
        error={removal.error}
        onClose={removal.close}
        onConfirm={() => removal.run(async (targets) => {
          const { deleted } = await deleteBankTransactions(bank!.id, targets.map((row) => row.id))
          await reload()
          onNotice(`${deleted} mutasi dihapus.`)
        })}
        description="Hanya baris dari berkas bank yang dihapus. Jurnal dan saldo buku tidak berubah, dan berkasnya bisa diimpor lagi."
      />
    </section>
  )
}

function MatchDialog({ transaction, scale, onClose, onRecord, onMatched }: { transaction: BankTransaction; scale: number; onClose: () => void; onRecord: () => void; onMatched: (number: string) => void }) {
  const [candidates, setCandidates] = useState<BankMatchCandidate[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let cancelled = false
    listMatchCandidates(transaction.id)
      .then((value) => { if (!cancelled) setCandidates(value ?? []) })
      .catch((cause) => { if (!cancelled) { setCandidates([]); setError(messageOf(cause, 'Calon jurnal gagal dimuat.')) } })
    return () => { cancelled = true }
  }, [transaction.id])

  async function choose(candidate: BankMatchCandidate) {
    setBusy(true); setError(null)
    try { await matchBankTransaction(transaction.id, candidate.journal_id); onMatched(candidate.journal_number) }
    catch (cause) { setError(messageOf(cause)); setBusy(false) }
  }

  return <Modal
    open
    title="Cocokkan dengan jurnal"
    description={`${formatDate(transaction.transaction_date)}, ${transaction.amount_minor > 0 ? 'uang masuk' : 'uang keluar'} ${formatMinor(Math.abs(transaction.amount_minor), scale)}. ${transaction.description}`}
    onClose={onClose}
    footer={<>
      <Button type="button" variant="ghost" onClick={onClose}>Tutup</Button>
      <Button type="button" variant={candidates?.length ? 'secondary' : 'primary'} disabled={busy || candidates === null} onClick={onRecord}>{transaction.amount_minor > 0 ? 'Catat kas masuk baru' : 'Catat kas keluar baru'}</Button>
    </>}
  >
    {error && <p className="modal-error" role="alert">{error}</p>}
    {candidates === null ? <div className="loading" role="status">Mencari jurnal…</div> : candidates.length === 0 ? (!error && <p className="modal-note">Tidak ada jurnal di rekening ini dengan nilai yang sama dalam 14 hari sebelum atau sesudahnya. Kemungkinan transaksinya belum dicatat.</p>) : (
      <ul className="match-list">{candidates.map((candidate) => (
        <li key={candidate.journal_id}>
          <div><strong className="mono">{candidate.journal_number}</strong><span>{formatDate(candidate.transaction_date)}{candidate.days_apart > 0 ? `, beda ${candidate.days_apart} hari` : ', tanggal sama'}</span><p>{candidate.description}</p></div>
          <Button type="button" variant="secondary" disabled={busy} aria-label={`Cocokkan dengan ${candidate.journal_number}`} onClick={() => void choose(candidate)}>Cocokkan</Button>
        </li>
      ))}</ul>
    )}
  </Modal>
}

function ReconcileDialog({ bank, rows, scale, onClose, onDone }: { bank: BankAccount; rows: BankTransaction[]; scale: number; onClose: () => void; onDone: (message: string) => void }) {
  // Bawaan: bulan dari mutasi terakhir yang belum selesai.
  const open = rows.filter((row) => row.status !== 'RECONCILED')
  const initial = monthRange((open[open.length - 1]?.transaction_date ?? localToday()).slice(0, 7))
  const [start, setStart] = useState(initial.start)
  const [end, setEnd] = useState(initial.end)
  const [balance, setBalance] = useState('')
  const [ledger, setLedger] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLedger(null)
    if (!end) return
    getBankSummary(bank.id, end).then((value) => { if (!cancelled) setLedger(value.ledger_minor) }).catch((cause) => { if (!cancelled) setError(messageOf(cause, 'Saldo buku gagal dimuat.')) })
    return () => { cancelled = true }
  }, [bank.id, end])

  const within = rows.filter((row) => row.transaction_date.slice(0, 10) >= start && row.transaction_date.slice(0, 10) <= end)
  const pending = within.filter((row) => row.status === 'UNMATCHED').length
  const matched = within.filter((row) => row.status === 'MATCHED')
  const difference = ledger === null || balance === '' || balance === '-' ? null : Math.round(Number(balance) * 10 ** scale) - ledger

  return <FormModal
    open
    size="sm"
    title={`Rekonsiliasi ${bank.name}`}
    description="Pastikan saldo di rekening koran sama dengan saldo di pembukuan."
    submitLabel="Selesaikan rekonsiliasi"
    busy={busy}
    error={error}
    onClose={onClose}
    onSubmit={async () => {
      if (pending > 0) { setError(`Masih ada ${pending} mutasi yang belum cocok di periode ini.`); return }
      if (matched.length === 0) { setError('Belum ada mutasi yang cocok di periode ini.'); return }
      setBusy(true); setError(null)
      try {
        await reconcileBank(bank.id, { start_date: start, end_date: end, statement_end: balance, transaction_ids: matched.map((row) => row.id) })
        onDone(`Rekonsiliasi ${bank.name} sampai ${formatDate(end)} selesai.`)
      } catch (cause) { setError(messageOf(cause)); setBusy(false) }
    }}
  >
    <div className="form-row">
      <label>Dari tanggal<input type="date" value={start} max={end} required onChange={(event) => setStart(event.target.value)} /></label>
      <label>Sampai tanggal<input type="date" value={end} min={start} required onChange={(event) => setEnd(event.target.value)} /></label>
    </div>
    <label>Saldo akhir di rekening koran<MoneyInput value={balance} onChange={setBalance} allowNegative required placeholder="0" /></label>
    <dl className="reconcile-check">
      <div><dt>Saldo buku pada tanggal akhir</dt><dd className="mono">{ledger === null ? '…' : formatMinor(ledger, scale)}</dd></div>
      <div className={difference ? 'is-off' : undefined}><dt>Selisih</dt><dd className="mono">{difference === null ? 'Isi saldo bank' : formatMinor(difference, scale)}</dd></div>
      <div className={pending ? 'is-off' : undefined}><dt>Mutasi belum cocok</dt><dd>{pending}</dd></div>
      <div><dt>Mutasi cocok yang diselesaikan</dt><dd>{matched.length}</dd></div>
    </dl>
    {difference !== null && difference !== 0 && <p className="field-hint is-warning">Biasanya karena ada transaksi yang belum diimpor, tercatat dua kali, atau saldo awal rekening belum diisi.</p>}
  </FormModal>
}
