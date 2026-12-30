import { type DragEvent, type FormEvent, useEffect, useRef, useState } from 'react'
import { listOpeningBalances } from '../api/accounting'
import { downloadImportTemplate, IMPORT_KINDS, uploadImport, type ImportKind } from '../api/imports'
import type { ImportResult } from '../types/reports'
import { Icon } from '../components/Icon'
import { messageOf } from '../components/Modal'
import { Button, PageHeader, cx } from '../components/ui'
import { IMPORT_EVENT, takeImportTarget } from '../lib/importTarget'
import { requestTab, type PageKey } from '../lib/menu'

const kinds: Record<ImportKind, { label: string; noun: string; fill: string; needs?: string; result: { label: string; page: PageKey } }> = {
  accounts: { label: 'Daftar akun', noun: 'akun', fill: 'Nomor, nama, dan tipe akun. Akun induk boleh ditulis di baris mana saja.', result: { label: 'Lihat daftar akun', page: 'gl.account' } },
  units: { label: 'Satuan', noun: 'satuan', fill: 'Kode dan nama satuan, misalnya PCS dan Buah.', result: { label: 'Lihat satuan', page: 'inventory.unit' } },
  warehouses: { label: 'Gudang', noun: 'gudang', fill: 'Kode, nama, dan alamat gudang.', result: { label: 'Lihat gudang', page: 'inventory.warehouse' } },
  items: { label: 'Barang dan jasa', noun: 'barang', fill: 'Kode, nama, jenis, dan satuan. Nomor akun boleh kosong; akun bawaan yang dipakai.', needs: 'Satuan yang dipakai barang harus sudah ada di aplikasi.', result: { label: 'Lihat barang', page: 'inventory.item' } },
  contacts: { label: 'Pelanggan dan pemasok', noun: 'kontak', fill: 'Nama kontak dan jenisnya. Email, telepon, dan NPWP boleh kosong.', result: { label: 'Lihat pelanggan', page: 'sales.customer' } },
  'opening-balances': { label: 'Saldo awal', noun: 'saldo akun', fill: 'Template sudah berisi semua akun Anda. Isi kolom Debit atau Kredit; akun tanpa saldo biarkan kosong.', needs: 'Total Debit dan Kredit harus sama. Selisihnya bisa diisi di akun Saldo Awal.', result: { label: 'Lihat saldo akun', page: 'gl.account' } },
}

export function ImportPage({ openingDate, onNotice }: { openingDate: string; onNotice: (message: string) => void }) {
  const [kind, setKind] = useState<ImportKind>(() => takeImportTarget() ?? 'accounts')
  const [pickedDate, setPickedDate] = useState<string | null>(null)
  const effectiveDate = pickedDate ?? openingDate
  const [posted, setPosted] = useState(0)
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'template' | 'upload' | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const outcome = useRef<HTMLDivElement>(null)
  const current = kinds[kind]

  function choose(next: ImportKind) {
    takeImportTarget()
    setKind(next); setFile(null); setResult(null); setError(null)
  }

  useEffect(() => {
    const follow = (event: Event) => choose((event as CustomEvent<ImportKind>).detail)
    window.addEventListener(IMPORT_EVENT, follow)
    return () => window.removeEventListener(IMPORT_EVENT, follow)
  }, [])

  // Saldo awal bisa sudah diisi lewat Persiapan awal atau unggahan sebelumnya.
  useEffect(() => {
    if (kind !== 'opening-balances') return
    void listOpeningBalances().then((rows) => setPosted(rows.length)).catch(() => setPosted(0))
  }, [kind, result])

  function pick(candidate: File | undefined) {
    if (!candidate) return
    setResult(null)
    if (!/\.(xlsx|csv)$/i.test(candidate.name)) {
      setFile(null)
      setError(`${candidate.name} bukan berkas Excel .xlsx. Buka berkasnya, pilih Simpan Sebagai, lalu pilih Excel Workbook (.xlsx).`)
      return
    }
    setError(null)
    setFile(candidate)
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    pick(event.dataTransfer.files[0])
  }

  async function template() {
    setBusy('template'); setError(null)
    try { await downloadImportTemplate(kind) } catch { setError('Template belum bisa diunduh. Periksa koneksi lalu coba lagi.') } finally { setBusy(null) }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!file) { setError('Pilih berkas Excel yang sudah diisi.'); return }
    setBusy('upload'); setError(null); setResult(null)
    try {
      const value = await uploadImport(kind, file, kind === 'opening-balances' ? effectiveDate : undefined)
      setResult(value)
      setFile(null)
      onNotice(`${value.imported} ${current.noun} berhasil diimpor.`)
    } catch (caught) {
      setError(messageOf(caught, 'Impor gagal. Coba lagi beberapa saat lagi.'))
    } finally {
      setBusy(null)
      requestAnimationFrame(() => outcome.current?.focus())
    }
  }

  return (
    <section className="import-page">
      <PageHeader title="Impor data dari Excel" description="Unduh template, isi di Excel, lalu unggah. Bila ada satu baris yang salah, tidak ada data yang masuk, jadi aman untuk dicoba lagi." />

      <div className="import-layout">
        <nav className="panel import-kinds" aria-label="Jenis data">
          <p>Kerjakan dari atas bila memindahkan data lengkap.</p>
          {IMPORT_KINDS.map((candidate) => (
            <button key={candidate} type="button" className={cx(kind === candidate && 'active')} aria-current={kind === candidate ? 'true' : undefined} onClick={() => choose(candidate)}>
              {kinds[candidate].label}
            </button>
          ))}
        </nav>

        <form className="panel import-steps" onSubmit={(event) => void submit(event)}>
          <h2>{current.label}</h2>

          <div className="import-step">
            <h3>1. Isi template</h3>
            <p>{current.fill}{current.needs && <> {current.needs}</>}</p>
            <Button type="button" variant="secondary" icon="sheet" disabled={busy !== null} onClick={() => void template()}>
              {busy === 'template' ? 'Menyiapkan…' : 'Unduh template Excel'}
            </Button>
          </div>

          <div className="import-step">
            <h3>2. Unggah berkas</h3>
            <div className={cx('drop-zone', dragging && 'is-dragging', file && 'has-file')} onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={drop}>
              <Icon name="sheet" />
              <div>
                <strong>{file ? file.name : 'Tarik berkas Excel ke sini'}</strong>
                <span>{file ? `${Math.max(1, Math.round(file.size / 1024))} KB, siap diimpor` : '.xlsx, maksimum 2.000 baris'}</span>
              </div>
              <Button type="button" variant="secondary" onClick={() => input.current?.click()}>{file ? 'Ganti berkas' : 'Pilih berkas'}</Button>
              <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Berkas Excel" accept=".xlsx,.csv" onChange={(event) => { pick(event.target.files?.[0]); event.target.value = '' }} />
            </div>
            {kind === 'opening-balances' && (
              <label className="import-date">Tanggal saldo awal
                <input type="date" value={effectiveDate} onChange={(event) => setPickedDate(event.target.value)} required />
              </label>
            )}
            {kind === 'opening-balances' && posted > 0 && !result && <p className="field-hint is-warning" role="status">{posted} saldo awal sudah tersimpan. Unggahan ini menambah saldo tersebut, bukan menggantinya, jadi isi hanya akun yang belum ada.</p>}
          </div>

          <div ref={outcome} tabIndex={-1} className="import-outcome">
            {error && <div className="notice is-error" role="alert"><Icon name="warning" /><div><strong>Belum ada data yang masuk</strong><p>{error}</p></div></div>}
            {result && (
              <div className="notice is-success" role="status">
                <Icon name="check" />
                <div>
                  <strong>{result.imported} {current.noun} masuk</strong>
                  {result.warnings.map((warning) => <p key={warning}>{warning}</p>)}
                  <button type="button" className="link-button" onClick={() => requestTab(current.result.page)}>{current.result.label}</button>
                </div>
              </div>
            )}
          </div>

          <div className="setup-actions"><Button disabled={busy !== null || !file}>{busy === 'upload' ? 'Mengimpor…' : `Impor ${current.label.toLowerCase()}`}</Button></div>
        </form>
      </div>
    </section>
  )
}
