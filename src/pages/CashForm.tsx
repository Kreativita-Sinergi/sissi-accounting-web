import { MoneyInput } from '../components/ui'
import { useMemo, useState } from 'react'
import { AccountSelect } from '../components/AccountSelect'
import { ActionRail, DocumentShell, IconTabs, LookupField, type IconTab } from '../components/FormShell'
import { messageOf } from '../components/Modal'
import { Icon } from '../components/Icon'
import { toAccountOptions } from '../lib/accounts'
import { decimal, formatMoney, fromMinor } from '../lib/money'
import { useTabHandle } from '../store/tabs'
import type { Account, Contact } from '../types/accounting'
import type { CashTransaction } from '../types/operations'
import type { CashTransactionInput } from '../api/operations'
import { localToday as today } from '../lib/period'

type Line = { id: string; account_id: string; description: string; amount: string }

const lineId = () => Math.random().toString(36).slice(2, 10)
const emptyLine = (): Line => ({ id: lineId(), account_id: '', description: '', amount: '0' })

const titles = { RECEIPT: 'Kas masuk', PAYMENT: 'Kas keluar', TRANSFER: 'Transfer kas & bank' } as const

/**
 * Form Kas Masuk / Kas Keluar / Transfer Kas & Bank mengikuti pola FORM
 * TRANSAKSI (§4.3): header, ikon tab vertikal, grid rincian, dan rail aksi.
 */
export function CashForm({ kind, scale, initial, cashAccounts, accounts, contacts, onCancel, onSave, onSaved, onNotice }: {
  kind: 'RECEIPT' | 'PAYMENT' | 'TRANSFER'
  scale: number
  /** Transaksi terposting yang sedang diubah; tanpa ini form mencatat transaksi baru. */
  initial?: CashTransaction
  cashAccounts: Account[]
  accounts: Account[]
  contacts: Contact[]
  onCancel: () => void
  onSave: (input: CashTransactionInput) => Promise<CashTransaction>
  onSaved: (saved: CashTransaction, again: boolean) => void
  onNotice: (message: string) => void
}) {
  const [panel, setPanel] = useState('lines')
  const minor = (value: number) => String(fromMinor(value, scale))
  const [accountId, setAccountId] = useState(initial?.account_id ?? cashAccounts[0]?.id ?? '')
  const [destinationId, setDestinationId] = useState(initial?.destination_account_id ?? '')
  const [contactId, setContactId] = useState(initial?.contact_id ?? '')
  const [transactionDate, setTransactionDate] = useState(initial?.transaction_date.slice(0, 10) ?? today())
  const [memo, setMemo] = useState(initial?.memo ?? '')
  const [amount, setAmount] = useState(initial && kind === 'TRANSFER' ? minor(initial.total_minor) : '0')
  const [fee, setFee] = useState(initial ? minor(initial.fee_minor) : '0')
  const [feeAccountId, setFeeAccountId] = useState(initial?.fee_account_id ?? '')
  const [lines, setLines] = useState<Line[]>(() => initial?.lines?.length
    ? initial.lines.map((line) => ({ id: lineId(), account_id: line.account_id, description: line.description, amount: minor(line.amount_minor) }))
    : [emptyLine()])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saved, setSaved] = useState<CashTransaction | null>(null)

  const label = saved?.number ?? (initial ? `Ubah ${initial.number}` : `${titles[kind]} baru`)
  useTabHandle(dirty, label)

  const isTransfer = kind === 'TRANSFER'
  const total = isTransfer ? decimal(amount) : lines.reduce((sum, line) => sum + decimal(line.amount), 0)
  const selectedCashAccount = useMemo(
    () => cashAccounts.find((account) => account.id === accountId) ?? accounts.find((account) => account.id === accountId),
    [accounts, accountId, cashAccounts],
  )
  const cashAccountOptions = useMemo(() => toAccountOptions(cashAccounts), [cashAccounts])
  const destinationAccountOptions = useMemo(
    () => toAccountOptions(cashAccounts, { disabledId: accountId, disabledBadge: 'Rekening asal' }),
    [accountId, cashAccounts],
  )
  const lineAccountOptions = useMemo(
    () => toAccountOptions(accounts, {
      disabledId: accountId,
      disabledBadge: kind === 'RECEIPT' ? 'Akun Kas/Bank (Debit otomatis)' : 'Akun Kas/Bank (Kredit otomatis)',
    }),
    [accounts, accountId, kind],
  )
  const expenseAccountOptions = useMemo(
    () => toAccountOptions(accounts.filter((account) => ['EXPENSE', 'OTHER_EXPENSE', 'COGS'].includes(account.type))),
    [accounts],
  )

  function touch<T>(setter: (value: T) => void) {
    return (value: T) => { setDirty(true); setter(value) }
  }

  function updateLine(index: number, patch: Partial<Line>) {
    setDirty(true)
    setLines((current) => current.map((line, position) => position === index ? { ...line, ...patch } : line))
  }

  async function save(again: boolean) {
    if (!accountId) { setError('Akun kas/bank wajib dipilih.'); return }
    if (isTransfer && !destinationId) { setError('Rekening tujuan wajib dipilih.'); return }
    const filled = lines.filter((line) => line.account_id && decimal(line.amount) > 0)
    if (!isTransfer && filled.length === 0) { setError('Rincian wajib diisi minimal satu baris dengan akun dan jumlah.'); setPanel('lines'); return }
    if (isTransfer && decimal(fee) > 0 && !feeAccountId) { setError('Akun biaya wajib dipilih ketika ada biaya transfer.'); setPanel('info'); return }

    setSaving(true)
    setError(null)
    try {
      const created = await onSave({
        kind,
        transaction_date: transactionDate,
        account_id: accountId,
        destination_account_id: isTransfer ? destinationId : null,
        contact_id: contactId || null,
        fee_account_id: isTransfer && decimal(fee) > 0 ? feeAccountId : null,
        fee: isTransfer ? fee : '0',
        amount: isTransfer ? amount : undefined,
        memo,
        lines: isTransfer ? undefined : filled.map((line) => ({ account_id: line.account_id, description: line.description, amount: line.amount })),
      })
      setDirty(false)
      setSaved(created)
      onSaved(created, again)
      if (again) {
        setSaved(null)
        setLines([emptyLine()])
        setMemo('')
        setAmount('0')
      }
    } catch (cause) {
      setError(messageOf(cause, 'Transaksi kas gagal disimpan.'))
    } finally {
      setSaving(false)
    }
  }

  const panels: IconTab[] = [
    { key: 'lines', label: isTransfer ? 'Nilai transfer' : 'Rincian', icon: 'journal' },
    { key: 'info', label: 'Info lain', icon: 'empty' },
  ]

  return (
    <DocumentShell
      label={label}
      dirty={dirty}
      onBack={onCancel}
      rail={<ActionRail actions={[
        {
          icon: 'check', label: 'Simpan', primary: true, items: [
            { label: 'Simpan', onSelect: () => void save(false), disabled: (saving && 'Sedang menyimpan…') || (Boolean(saved) && 'Transaksi ini sudah tersimpan') },
            ...(initial ? [] : [{ label: 'Simpan & buat lagi', onSelect: () => void save(true), disabled: (saving && 'Sedang menyimpan…') || (Boolean(saved) && 'Transaksi ini sudah tersimpan') }]),
          ],
        },
        {
          icon: 'more', label: 'Lainnya', items: [
            { label: 'Kosongkan rincian', onSelect: () => { setLines([emptyLine()]); setDirty(true) }, disabled: isTransfer && 'Transfer tidak memakai rincian baris' },
            { label: 'Lihat jurnal', onSelect: () => onNotice(saved ? `Jurnal ${saved.number} sudah diposting; buka Buku Besar untuk rinciannya.` : ''), disabled: !saved && 'Tersedia setelah transaksi tersimpan' },
          ],
        },
      ]} />}
    >
      {error && <p className="modal-error">{error}</p>}
      {initial && !saved && (
        <p className="modal-note">
          Menyimpan perubahan akan membatalkan <strong>{initial.number}</strong> lewat jurnal pembalik bertanggal sama
          dan mencatat transaksi pengganti dengan nomor baru. Riwayat aslinya tetap tersimpan.
        </p>
      )}

      <div className="doc-header">
        <div className="doc-header-row">
          <div className="doc-field">
            <span className="lookup-label">{isTransfer ? 'Dari rekening' : 'Akun Kas/Bank'} <b>*</b></span>
            <AccountSelect
              value={accountId}
              onChange={touch(setAccountId)}
              options={cashAccountOptions}
              placeholder="Pilih akun kas/bank"
              searchPlaceholder="Ketik kode atau nama akun kas/bank…"
              ariaLabel={isTransfer ? 'Dari rekening' : 'Akun Kas/Bank'}
            />
          </div>
          <label className="doc-field">Tanggal <b>*</b><input type="date" value={transactionDate} onChange={(event) => touch(setTransactionDate)(event.target.value)} /></label>
        </div>
        <div className="doc-header-row">
          {isTransfer ? (
            <div className="doc-field">
              <span className="lookup-label">Ke rekening <b>*</b></span>
              <AccountSelect
                value={destinationId}
                onChange={touch(setDestinationId)}
                options={destinationAccountOptions}
                placeholder="Pilih rekening tujuan"
                searchPlaceholder="Ketik kode atau nama rekening tujuan…"
                ariaLabel="Ke rekening"
              />
            </div>
          ) : (
            <LookupField
              label={kind === 'RECEIPT' ? 'Diterima dari' : 'Dibayar kepada'}
              value={contactId}
              options={contacts.map((contact) => ({ value: contact.id, label: contact.name }))}
              onChange={touch(setContactId)}
              placeholder="Cari/Pilih kontak…"
            />
          )}
          <label className="doc-field">Nomor <b>*</b>
            <span className="flex items-center gap-1.5">
              <input aria-label="Nomor" value={saved?.number ?? `Otomatis (${kind === 'RECEIPT' ? 'KM' : kind === 'PAYMENT' ? 'KK' : 'TKB'})`} disabled />
            </span>
          </label>
        </div>
      </div>

      <div className="doc-panels">
        <IconTabs tabs={panels} active={panel} onChange={setPanel} />
        <div className="doc-panel">
          {panel === 'lines' && (isTransfer ? (
            <div className="doc-grid">
              <label className="doc-field">Nilai transfer <b>*</b><MoneyInput value={amount} onChange={touch(setAmount)} /></label>
              <label className="doc-field">Biaya transfer<MoneyInput value={fee} onChange={touch(setFee)} /></label>
              {decimal(fee) > 0 && (
                <div className="doc-field">
                  <span className="lookup-label">Akun biaya <b>*</b></span>
                  <AccountSelect
                    value={feeAccountId}
                    onChange={touch(setFeeAccountId)}
                    options={expenseAccountOptions}
                    placeholder="Pilih akun beban"
                    searchPlaceholder="Ketik kode atau nama akun beban…"
                    ariaLabel="Akun biaya"
                  />
                </div>
              )}
              <p className="modal-note sm:col-span-2">
                Rekening asal dikredit sebesar nilai transfer ditambah biaya, rekening tujuan didebit sebesar nilai transfer,
                dan biaya masuk ke akun beban yang dipilih.
              </p>
            </div>
          ) : (
            <div className="line-grid">
              <div className="line-picker">
                <strong>Rincian <b>*</b></strong>
                <AccountSelect
                  actionMode
                  className="line-picker-select is-end"
                  options={lineAccountOptions}
                  placeholder="Tambah dari akun"
                  ariaLabel="Cari atau pilih akun lawan"
                  onChange={(pickedId) => {
                    if (!pickedId) return
                    setDirty(true)
                    setLines((current) => (
                      current.length === 1 && !current[0].account_id && !current[0].description && decimal(current[0].amount) === 0
                        ? [{ ...current[0], account_id: pickedId }]
                        : [...current, { ...emptyLine(), account_id: pickedId }]
                    ))
                  }}
                />
                <button type="button" onClick={() => { setDirty(true); setLines((current) => [...current, emptyLine()]) }}><Icon name="plus" /> Baris</button>
              </div>
              <div className="table-wrap line-wrap">
                <table className="line-table">
                  <thead>
                    <tr>
                      <th style={{ minWidth: '190px' }}>Akun</th>
                      <th style={{ minWidth: '180px' }}>Keterangan</th>
                      <th className="number" style={{ width: '160px' }}>Jumlah</th>
                      <th style={{ width: '34px' }}><span className="sr-only">Hapus</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedCashAccount && (
                      <tr className="cash-auto-journal-row">
                        <td>
                          <div className="cash-auto-journal-account">
                            <strong>{selectedCashAccount.code} · {selectedCashAccount.name}</strong>
                            <span className="cash-auto-journal-pill">
                              {kind === 'RECEIPT' ? 'Debit otomatis' : 'Kredit otomatis'}
                            </span>
                          </div>
                        </td>
                        <td>
                          <span className="cash-auto-journal-desc">
                            {kind === 'RECEIPT' ? 'Akun penerima kas/bank (mengikuti pilihan di atas)' : 'Akun pengeluar kas/bank (mengikuti pilihan di atas)'}
                          </span>
                        </td>
                        <td className="number mono font-semibold">Rp {formatMoney(total, scale)}</td>
                        <td />
                      </tr>
                    )}
                    {lines.map((line, index) => (
                      <tr key={line.id}>
                        <td className="is-wide" data-label="Akun">
                          <AccountSelect
                            value={line.account_id}
                            onChange={(pickedId) => updateLine(index, { account_id: pickedId })}
                            options={lineAccountOptions}
                            placeholder="Pilih / ketik akun…"
                            searchPlaceholder="Ketik kode atau nama akun…"
                            ariaLabel={`Akun baris ${index + 1}`}
                          />
                        </td>
                        <td className="is-wide" data-label="Keterangan"><input aria-label={`Keterangan baris ${index + 1}`} value={line.description} onChange={(event) => updateLine(index, { description: event.target.value })} placeholder="Keterangan baris" /></td>
                        <td data-label="Jumlah"><MoneyInput className="number" aria-label={`Jumlah baris ${index + 1}`} value={line.amount} onChange={(value) => updateLine(index, { amount: value })} /></td>
                        <td className="line-remove-cell">
                          <button type="button" className="line-remove" onClick={() => { setDirty(true); setLines((current) => current.filter((_, position) => position !== index)) }} disabled={lines.length === 1} aria-label="Hapus baris">
                            <Icon name="close" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="line-hint">
                {selectedCashAccount ? (
                  <>
                    Jurnal otomatis: <strong>{kind === 'RECEIPT' ? 'Debit' : 'Kredit'} {selectedCashAccount.code} · {selectedCashAccount.name}</strong> sebesar{' '}
                    <strong>Rp {formatMoney(total, scale)}</strong> sebagai lawan dari rincian akun <strong>{kind === 'RECEIPT' ? 'Kredit' : 'Debit'}</strong> di atas.
                  </>
                ) : (
                  'Pilih Akun Kas/Bank di bagian atas; akun tersebut akan dijurnal otomatis sebagai lawan seluruh rincian ini.'
                )}
              </p>
            </div>
          ))}
          {panel === 'info' && (
            <div className="doc-grid">
              <label className="doc-field sm:col-span-2">Keterangan<input value={memo} onChange={(event) => touch(setMemo)(event.target.value)} placeholder="Catatan transaksi" /></label>
              {isTransfer && (
                <LookupField label="Kontak terkait" value={contactId} options={contacts.map((contact) => ({ value: contact.id, label: contact.name }))} onChange={touch(setContactId)} placeholder="Cari/Pilih kontak…" />
              )}
            </div>
          )}
        </div>
      </div>

      <div className="totals-footer">
        {isTransfer && decimal(fee) > 0 && <div className="totals-row"><span>Biaya transfer</span><span>{formatMoney(decimal(fee), scale)}</span></div>}
        <div className="totals-row is-total">
          <span>{titles[kind]}</span>
          <span>Rp {formatMoney(total, scale)}</span>
        </div>
      </div>
    </DocumentShell>
  )
}
