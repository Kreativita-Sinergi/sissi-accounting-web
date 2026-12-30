import { useCallback, useEffect, useMemo, useState } from 'react'
import { getLocalization, getReport } from '../api/accounting'
import type { IdentityProfile } from '../api/auth'
import { getCompanyProfile } from '../api/operations'
import { Icon } from '../components/Icon'
import { Button, Card, PageHeader } from '../components/ui'
import { decimal, formatDate, formatMoney } from '../lib/money'
import type { PageKey } from '../lib/menu'
import { useCan } from '../lib/rbac'
import type { AccountingSettings, BalanceSheet, LocalizationProfile, ProfitLoss } from '../types/accounting'
import type { Onboarding, OrganizationProfile } from '../types/operations'
import { localToday, monthStart } from '../lib/period'

const beginning = '1900-01-01'

type OwnerSnapshot = {
  company: OrganizationProfile | null
  localization: LocalizationProfile | null
  profitLoss: ProfitLoss | null
  balanceSheet: BalanceSheet | null
}


const businessCategory = (value: string | null | undefined) => {
  if (!value) return 'Bidang usaha belum dilengkapi'
  const labels: Record<string, string> = {
    SERVICE: 'Jasa', RETAIL: 'Ritel', DISTRIBUTION: 'Distribusi', MANUFACTURING: 'Manufaktur', OTHER: 'Lainnya',
  }
  return labels[value.toUpperCase()] ?? value
}

const addressOf = (company: OrganizationProfile | null) => {
  if (!company) return 'Alamat perusahaan belum dilengkapi'
  const region = [company.city, company.province, company.postal_code].filter(Boolean).join(', ')
  return [company.address_line, region].filter(Boolean).join(' · ') || 'Alamat perusahaan belum dilengkapi'
}

export function OverviewPage({
  settings,
  loading,
  notInitialized,
  onInitialize,
  onRetry,
  onboarding,
  onGetStarted,
  profile,
  scale,
  onNavigate,
}: {
  settings: AccountingSettings | null
  loading: boolean
  notInitialized: boolean
  onInitialize: () => void
  onRetry: () => void
  onboarding: Onboarding | null
  onGetStarted: () => void
  profile: IdentityProfile
  scale: number
  onNavigate: (key: PageKey) => void
}) {
  // Tanpa izin ini profil perusahaan tidak terbaca, jadi jangan tampil seolah kosong.
  const canManage = useCan('accounting.settings.manage')
  const [snapshot, setSnapshot] = useState<OwnerSnapshot | null>(null)
  const [snapshotLoading, setSnapshotLoading] = useState(false)

  const loadSnapshot = useCallback(async () => {
    if (!settings) return
    setSnapshotLoading(true)
    const today = localToday()
    const results = await Promise.allSettled([
      getCompanyProfile(),
      getLocalization(),
      getReport<ProfitLoss>('profit-loss', monthStart(), today),
      getReport<BalanceSheet>('balance-sheet', beginning, today),
    ])
    const value = <T,>(index: number): T | null => results[index].status === 'fulfilled'
      ? results[index].value as T
      : null
    setSnapshot({
      company: value<OrganizationProfile>(0),
      localization: value<LocalizationProfile>(1),
      profitLoss: value<ProfitLoss>(2),
      balanceSheet: value<BalanceSheet>(3),
    })
    setSnapshotLoading(false)
  }, [settings])

  useEffect(() => { void loadSnapshot() }, [loadSnapshot])
  useEffect(() => {
    window.addEventListener('sissi:company-changed', loadSnapshot)
    return () => window.removeEventListener('sissi:company-changed', loadSnapshot)
  }, [loadSnapshot])

  const company = snapshot?.company ?? null
  const localization = snapshot?.localization ?? null
  const legalName = company?.legal_name || localization?.legal_name || company?.name || profile.organization_name
  const taxIdentifier = localization?.tax_identifier || null
  const money = (value: string | undefined) => value === undefined ? '—' : formatMoney(decimal(value), scale)
  const profit = snapshot?.profitLoss ? decimal(snapshot.profitLoss.net_profit) : null

  const completeness = useMemo(() => {
    const checks = [
      { label: 'Nama resmi perusahaan', done: Boolean(company?.legal_name || localization?.legal_name) },
      { label: 'NPWP perusahaan', done: Boolean(taxIdentifier) },
      { label: 'Alamat kantor', done: Boolean(company?.address_line && company?.city && company?.province) },
      { label: 'Kontak perusahaan', done: Boolean(company?.email || company?.phone) },
      { label: 'Tanggal mulai data', done: Boolean(company?.data_start_date) },
    ]
    return { checks, percent: Math.round((checks.filter((item) => item.done).length / checks.length) * 100) }
  }, [company, localization, taxIdentifier])

  return (
    <section>
      <PageHeader
        compact={false}
        title={notInitialized ? 'Siapkan pembukuan' : 'Ringkasan perusahaan'}
        description={notInitialized ? 'Aktifkan pembukuan untuk mulai mencatat transaksi.' : 'Kondisi usaha bulan ini.'}
      />

      {!settings && !notInitialized ? (
        <div className="empty-state panel" role="status">
          <div className="empty-icon"><Icon name="building" /></div>
          <h2>{loading ? 'Memuat data perusahaan…' : 'Data perusahaan belum bisa dimuat'}</h2>
          {!loading && <><p>Periksa koneksi internet, lalu coba lagi. Data Anda tidak berubah.</p><Button onClick={onRetry}>Coba lagi</Button></>}
        </div>
      ) : !settings ? (
        <div className="empty-state panel">
          <div className="empty-icon"><Icon name="building" /></div>
          <h2>Siapkan buku perusahaan</h2>
          <p>Buku dibuat dalam Rupiah untuk tahun buku Januari sampai Desember, lengkap dengan daftar akun awal.</p>
          <Button disabled={loading} onClick={onInitialize}>{loading ? 'Menyiapkan…' : 'Aktifkan pembukuan'}</Button>
        </div>
      ) : (
        <>
          <Card className="owner-company-card">
            <div className="owner-company-identity">
              <div className="owner-company-mark">{legalName.replace(/^PT\.?\s*/i, '').slice(0, 2).toUpperCase()}</div>
              <div>
                <div className="owner-company-heading"><h2>{legalName}</h2></div>
                {canManage && <p>{businessCategory(company?.business_category ?? onboarding?.business_type)}{company?.business_field ? `, ${company.business_field}` : ''}</p>}
                {canManage && <span><Icon name="building" />{addressOf(company)}</span>}
              </div>
            </div>
            {canManage && <div className="owner-company-contact">
              <InfoLine label="NPWP" value={taxIdentifier ?? 'Belum dilengkapi'} muted={!taxIdentifier} />
              <InfoLine label="Status pajak" value={localization?.is_vat_registered ? `PKP${localization.vat_registration_number ? ` ${localization.vat_registration_number}` : ''}` : 'Non-PKP'} />
              <InfoLine label="Kontak" value={company?.email || company?.phone || 'Belum dilengkapi'} muted={!company?.email && !company?.phone} />
            </div>}
            {canManage && <Button variant="secondary" onClick={() => onNavigate('company.info')}>Ubah info perusahaan</Button>}
          </Card>

          <div className="owner-kpi-grid" aria-busy={snapshotLoading}>
            <OwnerMetric label="Pendapatan bulan ini" value={money(snapshot?.profitLoss?.revenue)} note={`Sampai ${formatDate(localToday())}`} />
            <OwnerMetric label="Laba bersih bulan ini" value={money(snapshot?.profitLoss?.net_profit)} note={profit === null ? 'Belum ada data' : profit > 0 ? 'Untung' : profit < 0 ? 'Rugi' : 'Impas'} danger={profit !== null && profit < 0} />
            <OwnerMetric label="Total aset" value={money(snapshot?.balanceSheet?.total_assets)} note="Semua yang dimiliki usaha" />
            <OwnerMetric label="Total kewajiban" value={money(snapshot?.balanceSheet?.total_liabilities)} note={snapshot?.balanceSheet?.balanced === false ? 'Neraca tidak seimbang, periksa jurnal' : 'Semua yang harus dibayar'} danger={snapshot?.balanceSheet?.balanced === false} />
          </div>

          {onboarding && !onboarding.completed_at && (
            <Card className="get-started-banner">
              <div className="get-started-ring"><strong>{Math.round((new Set([...onboarding.completed_steps, ...onboarding.skipped_steps]).size / 10) * 100)}%</strong><span>selesai</span></div>
              <div><h2>Lengkapi persiapan awal</h2><p>Lanjutkan dari langkah {onboarding.current_step}. Yang belum sempat boleh dilewati.</p></div>
              <Button onClick={onGetStarted}>Lanjutkan persiapan</Button>
            </Card>
          )}

          <div className="owner-detail-grid">
            {canManage && <Card className="owner-readiness-card">
              <header><div><h2>Kelengkapan data</h2></div><strong>{completeness.percent}%</strong></header>
              <div className="owner-progress"><i style={{ width: `${completeness.percent}%` }} /></div>
              <div className="owner-checklist">
                {completeness.checks.map((item) => <div key={item.label} className={item.done ? 'done' : undefined}><span><Icon name={item.done ? 'check' : 'warning'} /></span>{item.label}<small>{item.done ? 'Lengkap' : 'Perlu diisi'}</small></div>)}
              </div>
            </Card>}

            <Card className="owner-books-card">
              <header><div><h2>Pengaturan pembukuan</h2></div></header>
              <div className="owner-book-grid">
                <InfoLine label="Mata uang" value={settings.currency_code === 'IDR' ? 'Rupiah (IDR)' : settings.currency_code} />
                <InfoLine label="Zona waktu" value={settings.timezone} />
                <InfoLine label="Tahun buku" value={`Mulai ${new Date(2026, settings.fiscal_year_start_month - 1, 1).toLocaleDateString('id-ID', { month: 'long' })}`} />
                {canManage && <InfoLine label="Mulai mencatat" value={company?.data_start_date ? formatDate(company.data_start_date) : 'Belum ditentukan'} muted={!company?.data_start_date} />}
              </div>
            </Card>
          </div>

        </>
      )}
    </section>
  )
}

function InfoLine({ label, value, muted = false }: { label: string; value: string; muted?: boolean }) {
  return <div className="owner-info-line"><span>{label}</span><strong className={muted ? 'muted' : undefined}>{value}</strong></div>
}

function OwnerMetric({ label, value, note, danger }: { label: string; value: string; note: string; danger?: boolean }) {
  return <Card className={`owner-metric${danger ? ' danger' : ''}`}><span>{label}</span><strong className="mono">{value}</strong><small>{note}</small></Card>
}
