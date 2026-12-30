import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createContact, getLocalization, listBankAccounts, listOpeningBalances, postOpeningBalance, saveLocalization, updateSettings, type OpeningBalance } from '../api/accounting'
import { createInvitation, getCompanyProfile, saveOnboarding } from '../api/operations'
import { AccountSelect } from '../components/AccountSelect'
import { Icon, type IconName } from '../components/Icon'
import { ConfirmDialog, messageOf } from '../components/Modal'
import { Button, Card, MoneyInput, PageHeader, cx } from '../components/ui'
import { toAccountOptions } from '../lib/accounts'
import { openImport } from '../lib/importTarget'
import type { PageKey } from '../lib/menu'
import { formatDate, formatMinor, formatMoney } from '../lib/money'
import { isDetailed, openingLines, summarizeOpening, usualOpeningRows, type OpeningRow } from '../lib/openingBalance'
import { fiscalYearStart } from '../lib/period'
import { useAccess } from '../lib/rbac'
import { useLedgerRefresh, useMasterRefresh } from '../lib/refresh'
import { notifyTaxChanged } from '../lib/taxModules'
import { taxFeatures } from '../lib/taxOptions'
import type { Account, AccountingSettings, LocalizationProfile } from '../types/accounting'
import type { Onboarding } from '../types/operations'
import { AccessPage } from './AccessPage'

type StepKey = 'company' | 'books' | 'business' | 'coa' | 'opening' | 'contacts' | 'catalog' | 'controls' | 'team' | 'review'

const steps: Array<{ key: StepKey; title: string; intro: string }> = [
  { key: 'company', title: 'Profil perusahaan', intro: 'Nama dan NPWP ini muncul di dokumen yang dicetak.' },
  { key: 'books', title: 'Pengaturan buku', intro: 'Menentukan awal tahun buku dan zona waktu pencatatan.' },
  { key: 'business', title: 'Jenis usaha dan fitur', intro: 'Pilih yang dipakai saja. Semuanya bisa diubah nanti.' },
  { key: 'coa', title: 'Daftar akun', intro: 'Akun dasar sudah dibuatkan. Tambah akun sendiri bila perlu.' },
  { key: 'opening', title: 'Saldo awal', intro: 'Isi saldo per tanggal mulai memakai aplikasi. Boleh sebagian dulu.' },
  { key: 'contacts', title: 'Pelanggan dan pemasok', intro: 'Tambahkan satu per satu, atau impor sekaligus dari Excel.' },
  { key: 'catalog', title: 'Barang dan gudang', intro: 'Diperlukan bila Anda menjual atau menyimpan barang.' },
  { key: 'controls', title: 'Bank, pajak, dan nomor dokumen', intro: 'Pengaturan bawaan sudah bisa dipakai. Buka yang ingin disesuaikan.' },
  { key: 'team', title: 'Tim dan hak akses', intro: 'Atur izin setiap peran, lalu undang anggota.' },
  { key: 'review', title: 'Selesai', intro: 'Periksa ringkasannya sebelum mulai mencatat.' },
]
const features = [
  ['SALES', 'Penjualan', 'Penawaran, faktur, dan piutang'], ['PURCHASING', 'Pembelian', 'Pesanan, faktur pemasok, dan utang'],
  ['INVENTORY', 'Persediaan', 'Stok per gudang dan harga pokok'], ['PAYROLL', 'Penggajian', 'Jurnal gaji dan potongannya'],
  ['MANUFACTURING', 'Manufaktur', 'Bahan baku menjadi barang jadi'], ['MULTI_CURRENCY', 'Mata uang asing', 'Faktur valas dan selisih kurs'],
] as const
const businessTypes = { SERVICE: 'Jasa', RETAIL: 'Ritel', DISTRIBUTION: 'Distribusi', MANUFACTURING: 'Manufaktur', OTHER: 'Lainnya' }
const months = Array.from({ length: 12 }, (_, index) => new Date(2026, index, 1).toLocaleDateString('id-ID', { month: 'long' }))
const zones = [['Asia/Jakarta', 'WIB (Jakarta)'], ['Asia/Makassar', 'WITA (Makassar)'], ['Asia/Jayapura', 'WIT (Jayapura)']]
/** Langkah yang isinya memang disimpan dari halaman ini. */
const savedHere: StepKey[] = ['company', 'books', 'business', 'opening', 'contacts', 'team']
const text = (form: FormData, key: string) => String(form.get(key) ?? '').trim()

/**
 * Persiapan awal. Simpan dan Lanjut sengaja dua tombol terpisah: Simpan
 * menulis isian dan tetap di langkah ini, Lanjut hanya berpindah langkah.
 */
export function GetStartedPage({ onboarding, settings, accounts, onChanged, onNavigate, onNotice }: { onboarding: Onboarding; settings: AccountingSettings; accounts: Account[]; onChanged: (value: Onboarding) => void; onNavigate: (page: PageKey) => void; onNotice: (value: string) => void }) {
  const [step, setStep] = useState(() => Math.max(0, Math.min(steps.length - 1, onboarding.current_step - 1)))
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [leaving, setLeaving] = useState<number | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const current = steps[step]
  const completed = onboarding.completed_steps
  const resolved = useMemo(() => new Set([...onboarding.completed_steps, ...onboarding.skipped_steps]), [onboarding])
  const markDirty = useCallback(() => setDirty(true), [])

  async function persist(change: Partial<Onboarding>) {
    const next = { ...onboarding, ...change }
    const value = await saveOnboarding({
      business_type: next.business_type, enabled_workflows: next.enabled_workflows, completed_steps: next.completed_steps,
      skipped_steps: next.skipped_steps, current_step: next.current_step, dismissed: Boolean(next.dismissed_at),
    })
    onChanged(value)
    return value
  }

  const marked = (key: StepKey, state: 'completed' | 'skipped') => ({
    completed_steps: state === 'completed' ? [...completed.filter((value) => value !== key), key] : completed.filter((value) => value !== key),
    skipped_steps: state === 'skipped' ? [...onboarding.skipped_steps.filter((value) => value !== key), key] : onboarding.skipped_steps.filter((value) => value !== key),
  })

  async function run(action: () => Promise<unknown>) {
    setSaving(true); setError(null)
    try { await action(); return true } catch (cause) { setError(messageOf(cause, 'Belum tersimpan. Isian Anda masih ada; coba lagi.')); return false } finally { setSaving(false) }
  }

  /** Simpan: tulis data langkah ini, tandai selesai, dan tetap di sini. */
  async function save(action: () => Promise<Partial<Onboarding> | void>, message: string) {
    return run(async () => {
      const extra = await action()
      await persist({ ...marked(current.key, 'completed'), current_step: step + 1, ...(extra ?? {}) })
      setDirty(false)
      onNotice(message)
    })
  }

  function go(target: number) {
    setError(null); setDirty(false); setLeaving(null); setStep(target)
    requestAnimationFrame(() => heading.current?.focus())
  }

  /** Lanjut: tidak menulis isian. Langkah yang belum disimpan tercatat dilewati. */
  async function next() {
    const target = step + 1
    const state = resolved.has(current.key) ? {} : marked(current.key, savedHere.includes(current.key) ? 'skipped' : 'completed')
    if (await run(() => persist({ ...state, current_step: target + 1 }))) go(target)
  }

  function request(target: number) {
    if (target === step) return
    if (dirty) { setLeaving(target); return }
    if (target === step + 1) void next()
    else go(target)
  }

  async function finish() {
    // Langkah yang belum pernah dibuka ikut ditandai dilewati, supaya tombol
    // ini selalu benar-benar menyelesaikan persiapan.
    const untouched = steps.map((value) => value.key).filter((key) => key !== 'review' && !resolved.has(key))
    if (await run(() => persist({ completed_steps: [...new Set([...completed, 'review'])], skipped_steps: [...onboarding.skipped_steps.filter((key) => key !== 'review'), ...untouched], current_step: steps.length }))) {
      onNotice('Persiapan selesai. Anda bisa mulai mencatat transaksi.')
      onNavigate('company.dashboard')
    }
  }

  async function dismiss() {
    if (await run(() => persist({ dismissed_at: new Date().toISOString(), current_step: step + 1 }))) onNavigate('company.dashboard')
  }

  const shared: StepProps = { saving, saved: completed.includes(current.key), dirty, markDirty, save, setError, onNavigate }
  const content: Record<StepKey, () => ReactNode> = {
    company: () => <CompanyStep {...shared} timezone={settings.timezone} />,
    books: () => <BooksStep {...shared} settings={settings} />,
    business: () => <BusinessStep key={onboarding.enabled_workflows.join()} {...shared} onboarding={onboarding} />,
    coa: () => <LinkStep items={[
      { icon: 'accounts', title: `${accounts.length} akun siap dipakai`, text: 'Lihat, ubah nama, atau tambah akun dengan nomor sendiri.', action: 'Buka daftar akun', onOpen: () => onNavigate('gl.account') },
      { icon: 'sheet', title: 'Punya daftar akun sendiri?', text: 'Unduh template, tempel nomor dan nama akun Anda, lalu unggah.', action: 'Impor akun dari Excel', onOpen: () => openImport('accounts') },
    ]} />,
    opening: () => <OpeningStep {...shared} accounts={accounts} scale={settings.currency_scale} fiscalMonth={settings.fiscal_year_start_month} />,
    contacts: () => <ContactStep {...shared} />,
    catalog: () => <LinkStep items={[
      { icon: 'boxes', title: 'Barang dan jasa', text: 'Buat satuan lebih dulu, lalu barangnya.', action: 'Buka barang dan jasa', onOpen: () => onNavigate('inventory.item') },
      { icon: 'sheet', title: 'Sudah punya daftar barang?', text: 'Isi kode, nama, dan satuan di template Excel.', action: 'Impor barang dari Excel', onOpen: () => openImport('items') },
    ]} />,
    controls: () => <ControlsStep onNavigate={onNavigate} />,
    team: () => <TeamStep {...shared} />,
    review: () => (
      <dl className="setup-summary">
        <div><dt>Jenis usaha</dt><dd>{businessTypes[onboarding.business_type]}</dd></div>
        <div><dt>Fitur aktif</dt><dd>{[...features.map(([key, label]) => [key, label] as const), ...taxFeatures.map((feature) => [feature.workflow, feature.title] as const)].filter(([key]) => onboarding.enabled_workflows.includes(key)).map(([, label]) => label).join(', ') || 'Pembukuan dasar'}</dd></div>
        <div><dt>Akun tersedia</dt><dd>{accounts.length}</dd></div>
        <div><dt>Belum diisi</dt><dd>{steps.filter((value) => value.key !== 'review' && !completed.includes(value.key)).map((value) => value.title).join(', ') || 'Semua sudah lengkap'}</dd></div>
      </dl>
    ),
  }

  return (
    <section>
      <PageHeader title="Persiapan awal" description="Simpan mencatat isian Anda. Lanjut hanya berpindah langkah, jadi setiap langkah boleh dilengkapi belakangan." action={<Button variant="ghost" disabled={saving} onClick={() => void dismiss()}>Kerjakan nanti</Button>} />
      <div className="onboarding-layout">
        <nav className="panel onboarding-steps" aria-label="Langkah persiapan">
          {steps.map((value, index) => {
            const done = completed.includes(value.key)
            return (
              <button key={value.key} type="button" className={cx(index === step && 'active', done && 'resolved')} aria-current={index === step ? 'step' : undefined} disabled={saving} onClick={() => request(index)}>
                <span>{done ? <Icon name="check" className="size-3.5" /> : index + 1}</span>
                <div><strong>{value.title}</strong><small>{done ? 'Selesai' : value.key === 'review' ? 'Ringkasan' : onboarding.skipped_steps.includes(value.key) ? 'Dilewati' : 'Belum diisi'}</small></div>
              </button>
            )
          })}
        </nav>
        <Card className="onboarding-card">
          <header className="onboarding-card-head">
            <p>Langkah {step + 1} dari {steps.length}</p>
            <h2 ref={heading} tabIndex={-1}>{current.title}</h2>
            <p>{current.intro}</p>
          </header>
          {error && <div className="notice is-error" role="alert"><Icon name="warning" /><div><p>{error}</p></div></div>}
          <div key={current.key}>{content[current.key]()}</div>
          <footer className="setup-nav">
            {step > 0 && <Button type="button" variant="ghost" disabled={saving} onClick={() => request(step - 1)}>Kembali</Button>}
            {current.key === 'review'
              ? <Button type="button" disabled={saving} onClick={() => void finish()}>{saving ? 'Menyelesaikan…' : 'Selesaikan persiapan'}</Button>
              : <Button type="button" variant={dirty ? 'secondary' : 'primary'} disabled={saving} onClick={() => request(step + 1)}>Lanjut</Button>}
          </footer>
        </Card>
      </div>
      <ConfirmDialog
        open={leaving !== null}
        title="Isian belum disimpan"
        description="Kalau pindah langkah sekarang, isian di halaman ini hilang. Pilih Batal lalu Simpan bila ingin mencatatnya."
        confirmLabel="Pindah tanpa menyimpan"
        busy={saving}
        onClose={() => setLeaving(null)}
        onConfirm={() => { const target = leaving!; if (target === step + 1) void next(); else go(target) }}
      />
    </section>
  )
}

type StepProps = {
  saving: boolean
  saved: boolean
  dirty: boolean
  markDirty: () => void
  save: (action: () => Promise<Partial<Onboarding> | void>, message: string) => Promise<boolean>
  setError: (message: string | null) => void
  onNavigate: (page: PageKey) => void
}

function SaveBar({ saving, saved, dirty, label, children }: { saving: boolean; saved: boolean; dirty: boolean; label: string; children?: ReactNode }) {
  return (
    <div className="setup-actions">
      <span className="save-state" role="status">{saved && !dirty && <><Icon name="check" className="size-4" /> Tersimpan</>}</span>
      {children}
      <Button variant={dirty ? 'primary' : 'secondary'} disabled={saving}>{saving ? 'Menyimpan…' : label}</Button>
    </div>
  )
}

function CompanyStep({ timezone, save, markDirty, ...state }: StepProps & { timezone: string }) {
  const [profile, setProfile] = useState<LocalizationProfile | null>(null)
  const [companyName, setCompanyName] = useState('')
  const [vat, setVat] = useState(false)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    void Promise.all([getLocalization().catch(() => null), getCompanyProfile().catch(() => null)]).then(([value, company]) => {
      if (cancelled) return
      setProfile(value); setCompanyName(company?.name ?? ''); setVat(value?.is_vat_registered ?? false); setReady(true)
    })
    return () => { cancelled = true }
  }, [])
  if (!ready) return <div className="loading" role="status">Memuat profil…</div>

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void save(async () => {
      await saveLocalization({
        country_code: 'ID', legal_name: text(form, 'legal_name'), tax_identifier: text(form, 'tax_identifier') || null,
        is_vat_registered: vat, vat_registration_number: vat ? text(form, 'vat_registration_number') || null : null, statutory_timezone: timezone,
      })
    }, 'Profil perusahaan disimpan.')
  }
  return (
    <form className="setup-form" onSubmit={submit} onChange={markDirty}>
      <label>Nama perusahaan<input name="legal_name" defaultValue={profile?.legal_name || companyName} placeholder="PT Contoh Indonesia" autoComplete="organization" required /></label>
      <label>NPWP (opsional)<input name="tax_identifier" className="mono" inputMode="numeric" defaultValue={profile?.tax_identifier ?? ''} /></label>
      <label className="check-row"><input type="checkbox" checked={vat} onChange={(event) => setVat(event.target.checked)} /><span>Perusahaan sudah dikukuhkan sebagai PKP</span></label>
      {vat && <label>Nomor pengukuhan PKP (opsional)<input name="vat_registration_number" defaultValue={profile?.vat_registration_number ?? ''} /></label>}
      <SaveBar {...state} label="Simpan profil" />
    </form>
  )
}

function BooksStep({ settings, save, markDirty, ...state }: StepProps & { settings: AccountingSettings }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void save(async () => { await updateSettings({ timezone: text(form, 'timezone'), fiscal_year_start_month: Number(form.get('fiscal_month')), enabled_modules: settings.enabled_modules }) }, 'Pengaturan buku disimpan.')
  }
  const known = zones.some(([value]) => value === settings.timezone)
  return (
    <form className="setup-form" onSubmit={submit} onChange={markDirty}>
      <div className="form-row">
        <label>Awal tahun buku<select name="fiscal_month" defaultValue={settings.fiscal_year_start_month}>{months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
        <label>Zona waktu<select name="timezone" defaultValue={settings.timezone}>{!known && <option value={settings.timezone}>{settings.timezone}</option>}{zones.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      <p className="setup-note">Pembukuan memakai mata uang <strong>{settings.currency_code}</strong>.</p>
      <SaveBar {...state} label="Simpan pengaturan" />
    </form>
  )
}

function BusinessStep({ onboarding, save, markDirty, ...state }: StepProps & { onboarding: Onboarding }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const all = [...features.map(([key]) => key as string), ...taxFeatures.map((feature) => feature.workflow)]
    void save(
      async () => ({ business_type: text(form, 'business_type') as Onboarding['business_type'], enabled_workflows: all.filter((key) => form.get(key) === 'on') }),
      'Fitur yang dipilih sudah aktif.',
    ).then((ok) => { if (ok) notifyTaxChanged() })
  }
  const option = (key: string, title: string, description: string) => (
    <label className="workflow-option" key={key}><input type="checkbox" name={key} defaultChecked={onboarding.enabled_workflows.includes(key)} /><span><strong>{title}</strong><small>{description}</small></span></label>
  )
  return (
    <form className="setup-form" onSubmit={submit} onChange={markDirty}>
      <label>Jenis usaha<select name="business_type" defaultValue={onboarding.business_type}>{Object.entries(businessTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <fieldset><legend>Fitur yang dipakai</legend><div className="workflow-grid">{features.map(([key, title, description]) => option(key, title, description))}</div></fieldset>
      <fieldset><legend>Pajak</legend><div className="workflow-grid is-single">{taxFeatures.map((feature) => option(feature.workflow, feature.title, feature.description))}</div></fieldset>
      <SaveBar {...state} label="Simpan pilihan" />
    </form>
  )
}

function OpeningStep({ accounts, scale, fiscalMonth, save, markDirty, setError, ...state }: StepProps & { accounts: Account[]; scale: number; fiscalMonth: number }) {
  const equity = accounts.find((account) => account.system_key === 'OPENING_BALANCE_EQUITY')
  const [date, setDate] = useState(() => fiscalYearStart(fiscalMonth))
  const [rows, setRows] = useState<OpeningRow[]>(() => usualOpeningRows(accounts))
  const [posted, setPosted] = useState<OpeningBalance[]>([])
  const nextKey = useRef(100)
  const load = useCallback(() => { void listOpeningBalances().then(setPosted).catch(() => setPosted([])) }, [])
  useEffect(load, [load])
  useLedgerRefresh(load)

  const options = useMemo(() => toAccountOptions(accounts.filter((account) => account.id !== equity?.id)), [accounts, equity])
  const summary = summarizeOpening(rows)
  const amount = (value: number) => formatMoney(value, scale)
  const change = (key: number, patch: Partial<OpeningRow>) => { markDirty(); setRows((current) => current.map((row) => row.key === key ? { ...row, ...patch } : row)) }
  const pick = (key: number, accountId: string) => change(key, { accountId, side: accounts.find((account) => account.id === accountId)?.normal_balance ?? 'DEBIT' })
  const detailedRow = rows.find((row) => Number(row.amount) && isDetailed(accounts.find((account) => account.id === row.accountId)))
  const repeated = rows.filter((row) => Number(row.amount)).map((row) => posted.find((line) => line.account_id === row.accountId)).filter((line) => line !== undefined)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (summary.error) { setError(summary.error); return }
    if (!equity) { setError('Akun Saldo Awal tidak aktif. Aktifkan kembali di Daftar Akun, lalu simpan lagi.'); return }
    void save(async () => { await postOpeningBalance({ transaction_date: date, description: 'Saldo awal', lines: openingLines(rows, equity.id) }) }, `Saldo awal ${summary.filled} akun disimpan.`)
      .then((ok) => { if (ok) setRows(usualOpeningRows(accounts)) })
  }

  return (
    <form className="setup-form" onSubmit={submit}>
      <div className="opening-top">
        <label>Saldo per tanggal<input type="date" value={date} required onChange={(event) => { markDirty(); setDate(event.target.value) }} /></label>
        <Button type="button" variant="secondary" icon="sheet" onClick={() => openImport('opening-balances')}>Isi lewat Excel</Button>
      </div>

      {posted.length > 0 && (
        <details className="form-more">
          <summary>{posted.length} saldo sudah tersimpan</summary>
          <ul className="opening-posted">{posted.map((line) => (
            <li key={`${line.journal_id}-${line.account_id}`}><span><span className="mono">{line.account_code}</span> · {line.account_name}</span><span>{formatDate(line.transaction_date)}</span><strong className="mono">{line.debit_minor ? `Debit ${formatMinor(line.debit_minor, scale)}` : `Kredit ${formatMinor(line.credit_minor, scale)}`}</strong></li>
          ))}</ul>
          <p className="field-hint">Salah isi? Batalkan jurnalnya di <button type="button" className="link-button" onClick={() => state.onNavigate('gl.journal')}>Jurnal Umum</button>, lalu isi ulang di sini.</p>
        </details>
      )}

      <div className="opening-grid" role="group" aria-label="Saldo per akun">
        <div className="opening-head" aria-hidden="true"><span>Akun</span><span>Posisi</span><span className="number">Saldo</span><span /></div>
        {rows.map((row, index) => (
          <div className="opening-row" key={row.key}>
            <AccountSelect value={row.accountId} options={options} placeholder="Pilih akun" ariaLabel={`Akun baris ${index + 1}`} onChange={(value) => pick(row.key, value)} />
            <select value={row.side} aria-label={`Posisi baris ${index + 1}`} onChange={(event) => change(row.key, { side: event.target.value as OpeningRow['side'] })}><option value="DEBIT">Debit</option><option value="CREDIT">Kredit</option></select>
            <MoneyInput className="number mono" allowNegative value={row.amount} placeholder="0" aria-label={`Saldo baris ${index + 1}`} onChange={(value) => change(row.key, { amount: value })} />
            <button type="button" className="line-remove" aria-label={`Hapus baris ${index + 1}`} onClick={() => { markDirty(); setRows((current) => current.filter((item) => item.key !== row.key)) }}><Icon name="close" className="size-4" /></button>
          </div>
        ))}
        <button type="button" className="link-button opening-add" onClick={() => { nextKey.current += 1; const key = nextKey.current; setRows((current) => [...current, { key, accountId: '', side: 'DEBIT', amount: '' }]) }}>Tambah akun</button>
      </div>

      <dl className="opening-totals">
        <div><dt>Debit</dt><dd className="mono">{amount(summary.debit)}</dd></div>
        <div><dt>Kredit</dt><dd className="mono">{amount(summary.credit)}</dd></div>
        <div><dt>{equity ? `Selisih ke ${equity.code} · ${equity.name}` : 'Selisih'}</dt><dd className="mono">{amount(Math.abs(summary.difference))}</dd></div>
      </dl>
      {repeated.length > 0 && <p className="field-hint is-warning" role="status">{repeated.map((line) => `${line.account_code} · ${line.account_name}`).join(', ')} sudah punya saldo awal. Menyimpan lagi akan menambah saldonya.</p>}
      {detailedRow && <p className="field-hint is-warning" role="status">Saldo piutang, utang, dan persediaan di sini masuk ke buku besar saja. Rincian per faktur atau per barang tidak ikut terbentuk.</p>}
      <SaveBar {...state} label="Simpan saldo awal" />
    </form>
  )
}

function ContactStep({ save, markDirty, ...state }: StepProps) {
  const [added, setAdded] = useState<string[]>([])
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const element = event.currentTarget
    const form = new FormData(element)
    const name = text(form, 'name')
    void save(async () => { await createContact({ type: text(form, 'type'), name, phone: text(form, 'phone') || null }) }, `${name} ditambahkan.`)
      .then((ok) => { if (!ok) return; setAdded((current) => [...current, name]); element.reset(); element.querySelector('input')?.focus() })
  }
  return (
    <form className="setup-form" onSubmit={submit} onChange={markDirty}>
      <div className="form-row">
        <label>Nama<input name="name" required autoComplete="off" /></label>
        <label>Sebagai<select name="type"><option value="CUSTOMER">Pelanggan</option><option value="SUPPLIER">Pemasok</option><option value="BOTH">Pelanggan dan pemasok</option></select></label>
      </div>
      <label>Telepon (opsional)<input name="phone" type="tel" autoComplete="off" /></label>
      {added.length > 0 && <p className="field-hint">Ditambahkan: {added.join(', ')}.</p>}
      <SaveBar {...state} saved={false} label="Simpan kontak"><Button type="button" variant="ghost" icon="sheet" onClick={() => openImport('contacts')}>Impor dari Excel</Button></SaveBar>
    </form>
  )
}

function ControlsStep({ onNavigate }: { onNavigate: (page: PageKey) => void }) {
  const [banks, setBanks] = useState<number | null>(null)
  const load = useCallback(() => { void listBankAccounts().then((rows) => setBanks((rows ?? []).length)).catch(() => setBanks(null)) }, [])
  useEffect(load, [load])
  useMasterRefresh(load)
  return <LinkStep items={[
    { icon: 'bankAdd', title: banks ? `${banks} rekening bank terdaftar` : 'Rekening bank', text: 'Tambahkan semua rekening perusahaan. Setiap rekening mendapat akun sendiri.', action: banks ? 'Kelola rekening' : 'Tambah rekening', onOpen: () => onNavigate('cash.account') },
    { icon: 'taxes', title: 'Pajak', text: 'Nyalakan PPN, PPh Potong/Pungut, atau Rekonsiliasi Fiskal sesuai kebutuhan.', action: 'Atur pajak', onOpen: () => onNavigate('tax.indonesia') },
    { icon: 'journal', title: 'Nomor dokumen', text: 'Format nomor faktur, pesanan, dan dokumen lain.', action: 'Atur penomoran', onOpen: () => onNavigate('settings.numbering') },
  ]} />
}

function TeamStep({ save, markDirty, ...state }: StepProps) {
  const { isSuperAdmin, roles } = useAccess()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const element = event.currentTarget
    const form = new FormData(element)
    void save(async () => { await createInvitation({ email: text(form, 'email'), role_code: text(form, 'role') }) }, `Undangan untuk ${text(form, 'email')} dibuat.`).then((ok) => { if (ok) element.reset() })
  }
  return (
    <div className="stack">
      <form className="setup-form" onSubmit={submit} onChange={markDirty}>
        <div className="form-row">
          <label>Email anggota<input type="email" name="email" required autoComplete="off" /></label>
          <label>Peran<select name="role" defaultValue="ACCOUNTANT" required>{roles.filter((role) => isSuperAdmin || !role.is_super_admin).map((role) => <option key={role.code} value={role.code}>{role.label}</option>)}</select></label>
        </div>
        <SaveBar {...state} saving={state.saving || roles.length === 0} saved={false} label="Undang anggota" />
      </form>
      {isSuperAdmin ? <AccessPage embedded /> : <p className="setup-note">Hak akses setiap peran diatur oleh pemilik organisasi.</p>}
    </div>
  )
}

function LinkStep({ items }: { items: Array<{ icon: IconName; title: string; text: string; action: string; onOpen: () => void }> }) {
  return (
    <ul className="setup-links">
      {items.map((item) => (
        <li key={item.title}><Icon name={item.icon} /><div><strong>{item.title}</strong><p>{item.text}</p></div><Button type="button" variant="secondary" onClick={item.onOpen}>{item.action}</Button></li>
      ))}
    </ul>
  )
}
