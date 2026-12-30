import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AxiosError } from 'axios'
import { createAccount, createJournal, deleteAccount, getSettings, initializeAccounting, listAccounts, setAccountActive, updateAccount } from './api/accounting'
import { Icon } from './components/Icon'
import { Shell } from './components/Shell'
import { TabContext, useTabs } from './store/tabs'
import { tileOf, type PageKey } from './lib/menu'
import { AccessProvider, WriteAccessProvider, useAccess } from './lib/rbac'
import { NotificationProvider } from './lib/notifications'
import { TaxModulesProvider, useTaxChange } from './lib/taxModules'
import { useMasterRefresh } from './lib/refresh'
import { fiscalYearStart } from './lib/period'
import { AccessDeniedPage } from './pages/AccessDeniedPage'
import { DashboardPage } from './pages/DashboardPage'
import { AccountsPage } from './pages/AccountsPage'
import { ActivityPage } from './pages/ActivityPage'
import { AccessPage } from './pages/AccessPage'
import { JournalPage } from './pages/JournalPage'
import { OverviewPage } from './pages/OverviewPage'
import { CompanyInfoPage } from './pages/CompanyInfoPage'
import { ReportsPage } from './pages/ReportsPage'
import { LedgerPage } from './pages/LedgerPage'
import { OperationsPage } from './pages/OperationsPage'
import { ModulePage } from './pages/ModulePage'
import { TaxSettingsPage } from './pages/TaxSettingsPage'
import { VatPage } from './pages/VatPage'
import { WithholdingPage } from './pages/WithholdingPage'
import { FiscalPage } from './pages/FiscalPage'
import { AdvancedPage } from './pages/AdvancedPage'
import { AuthPage } from './pages/AuthPage'
import { LandingPage } from './pages/LandingPage'
import { BillingWidget } from './components/BillingWidget'
import { ProductsPage } from './pages/ProductsPage'
import { DocumentsPage } from './pages/DocumentsPage'
import { ControlsPage } from './pages/ControlsPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { AssetsPage } from './pages/AssetsPage'
import { ImportPage } from './pages/ImportPage'
import { GetStartedPage } from './pages/GetStartedPage'
import { ScaffoldPage } from './pages/ScaffoldPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { HelpPage } from './pages/HelpPage'
import { ItemMasterPage } from './pages/ItemMasterPage'
import { CashBankPage } from './pages/CashBankPage'
import { BankMutationsPage } from './pages/BankMutationsPage'
import { getOnboarding } from './api/operations'
import type { Onboarding } from './types/operations'
import { clearSession, getStoredProfile, type AuthSession, type IdentityProfile } from './api/auth'
import type { Account, AccountingSettings, ApiEnvelope } from './types/accounting'

const statusOf = (error: unknown) => error instanceof AxiosError ? error.response?.status : undefined

export default function App() {
  const [profile, setProfile] = useState<IdentityProfile | null>(() => getStoredProfile())
  const [publicPath, setPublicPath] = useState(() => window.location.pathname)
  const { tabs, active, open, close, setActive, setDirty, rename, reorder } = useTabs()
  const [settings, setSettings] = useState<AccountingSettings | null>(null)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [onboarding, setOnboarding] = useState<Onboarding | null>(null)
  const [notInitialized, setNotInitialized] = useState(false)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState<string | null>(null)
  const onboardingRouted = useRef(false)

  // Pemberitahuan hilang sendiri; tanpa ini ia menutupi layar sampai ditutup.
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 6000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const refresh = useCallback(async () => {
    // Dimuat terpisah: peran yang tidak boleh membuka salah satunya tetap
    // mendapat sisanya, terutama jumlah desimal mata uang dari pengaturan.
    const [current, accountList, onboardingValue] = await Promise.allSettled([getSettings(), listAccounts(), getOnboarding()])
    if (current.status === 'fulfilled') setSettings(current.value)
    if (accountList.status === 'fulfilled') setAccounts(accountList.value)
    if (onboardingValue.status === 'fulfilled') setOnboarding(onboardingValue.value)
    // Hanya 404 pada pengaturan yang berarti pembukuan belum dibuat.
    setNotInitialized(current.status === 'rejected' && statusOf(current.reason) === 404)
    const failure = [current, accountList, onboardingValue].find((result) => result.status === 'rejected' && ![403, 404].includes(statusOf(result.reason) ?? 0))
    if (failure?.status === 'rejected') showError(failure.reason, setNotice)
    setLoading(false)
  }, [])

  useEffect(() => { if (profile) void refresh() }, [refresh, profile])
  // Akun juga lahir dari rekening bank, Impor Data, dan Pengaturan Pajak.
  useMasterRefresh(() => { if (profile) void listAccounts().then(setAccounts).catch(() => undefined) })
  // Persiapan awal menyimpan daftar fitur utuh. Tanpa muat ulang ini, simpan
  // berikutnya mengembalikan pilihan pajak yang lama.
  useTaxChange(() => {
    if (!profile) return
    void getOnboarding().then(setOnboarding).catch(() => undefined)
    void getSettings().then(setSettings).catch(() => undefined)
  })
  useEffect(() => { if (onboarding && !onboardingRouted.current && !onboarding.completed_at && !onboarding.dismissed_at) { onboardingRouted.current = true; if (active === 'company.dashboard') open('settings.setup') } }, [onboarding, open, active])
  useEffect(() => {
    const openTab = (event: Event) => open((event as CustomEvent<PageKey>).detail)
    window.addEventListener('sissi:open-tab', openTab)
    return () => window.removeEventListener('sissi:open-tab', openTab)
  }, [open])
  useEffect(() => {
    const disconnect = () => setProfile(null)
    window.addEventListener('sissi:unauthorized', disconnect)
    return () => window.removeEventListener('sissi:unauthorized', disconnect)
  }, [])

  useEffect(() => {
    const navigateBack = () => setPublicPath(window.location.pathname)
    window.addEventListener('popstate', navigateBack)
    return () => window.removeEventListener('popstate', navigateBack)
  }, [])

  function navigate(path: string) {
    window.history.pushState({}, '', path)
    setPublicPath(path)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function initialize() {
    setLoading(true)
    try {
      setSettings(await initializeAccounting())
      setNotInitialized(false)
      setAccounts(await listAccounts())
      setNotice('Accounting dan daftar akun berhasil disiapkan.')
    } catch (error) {
      showError(error, setNotice)
    } finally {
      setLoading(false)
    }
  }

  function replaceAccount(account: Account) {
    setAccounts((current) => current.map((item) => item.id === account.id ? account : item).sort((left, right) => left.code.localeCompare(right.code, 'id-ID', { numeric: true })))
  }

  // The account handlers let failures propagate so the calling modal can show
  // the reason inline; only successes raise a toast.
  async function accountCreate(input: { code: string; name: string; type: Account['type']; normal_balance?: Account['normal_balance']; parent_id: string | null }) {
    const account = await createAccount(input)
    setAccounts((current) => [...current, account].sort((left, right) => left.code.localeCompare(right.code, 'id-ID', { numeric: true })))
    setNotice('Akun berhasil dibuat.')
  }

  async function accountUpdate(id: string, input: { code: string; name: string; type: Account['type']; normal_balance?: Account['normal_balance']; parent_id: string | null }) {
    replaceAccount(await updateAccount(id, input))
    setNotice('Akun berhasil diperbarui.')
  }

  async function accountStatus(id: string, active: boolean) {
    replaceAccount(await setAccountActive(id, active))
    setNotice(active ? 'Akun diaktifkan kembali.' : 'Akun dinonaktifkan dan tetap tersimpan dalam histori.')
  }

  async function accountDelete(id: string) {
    await deleteAccount(id)
    setAccounts((current) => current.filter((account) => account.id !== id))
    setNotice('Akun berhasil dihapus permanen.')
  }

  function authenticated(session: AuthSession) { onboardingRouted.current = false; setLoading(true); setProfile(session.profile) }
  function logout() { clearSession(); setSettings(null); setAccounts([]); setOnboarding(null); onboardingRouted.current = false; navigate('/login'); setProfile(null) }
  if (!profile) {
    const invited = new URLSearchParams(window.location.search).has('invite')
    if (invited || publicPath === '/login' || publicPath === '/register') {
      return <AuthPage initialMode={publicPath === '/register' ? 'register' : 'login'} onAuthenticated={authenticated} onBack={() => navigate('/')} />
    }
    return <LandingPage onLogin={() => navigate('/login')} onRegister={() => navigate('/register')} onSubscribe={() => { sessionStorage.setItem('open_accounting_billing', '1'); navigate('/register') }} />
  }
  const activeAccounts = accounts.filter((account) => account.is_active)
  const scale = settings?.currency_scale ?? 0

  // Keep-alive (§3.4): setiap tab yang pernah dibuka tetap ter-mount; yang tidak
  // aktif hanya disembunyikan agar scroll, isi form, dan filter tidak hilang.
  function render(key: PageKey) {
    // Ubin yang sudah punya backend dilayani halaman aslinya; sisanya memakai
    // ScaffoldPage sehingga tata letaknya tetap sesuai Accurate.
    switch (key) {
      case 'company.monitor': return <DashboardPage scale={scale} />
      case 'company.dashboard': return <OverviewPage settings={settings} onboarding={onboarding} loading={loading} notInitialized={notInitialized} onInitialize={initialize} onRetry={() => { setLoading(true); void refresh() }} onGetStarted={() => open('settings.setup')} profile={profile!} scale={scale} onNavigate={open} />
      case 'settings.setup': return settings && onboarding ? <GetStartedPage settings={settings} onboarding={onboarding} accounts={activeAccounts} onChanged={(value) => { setOnboarding(value); void getSettings().then(setSettings) }} onNavigate={open} onNotice={setNotice} /> : null
      case 'settings.preference': return <AdvancedPage focus="mapping" accounts={activeAccounts} onNotice={setNotice} />
      case 'settings.import': return <ImportPage openingDate={fiscalYearStart(settings?.fiscal_year_start_month ?? 1)} onNotice={setNotice} />
      case 'settings.activity': return <ActivityPage />
      case 'settings.access': return <AccessPage />
      case 'company.info': return <CompanyInfoPage profile={profile!} onNotice={setNotice} />
      case 'settings.user': return <ControlsPage focus="user" profile={profile!} scale={scale} onNotice={setNotice} />
      case 'settings.role': return <ControlsPage focus="role" profile={profile!} scale={scale} onNotice={setNotice} />
      case 'settings.numbering': return <ControlsPage focus="numbering" profile={profile!} scale={scale} onNotice={setNotice} />
      case 'settings.integration': return <ControlsPage focus="integration" profile={profile!} scale={scale} onNotice={setNotice} />
      case 'company.project': return <ProjectsPage scale={scale} onNotice={setNotice} />
      case 'company.currency': return <ModulePage kind="currency" scale={scale} accounts={activeAccounts} onNotice={setNotice} />
      case 'company.department': return <AdvancedPage focus="department" accounts={activeAccounts} onNotice={setNotice} />
      case 'cash.account': return <AdvancedPage focus="bank" accounts={accounts} onNotice={setNotice} />
      case 'cash.in': return <CashBankPage kind="RECEIPT" scale={scale} accounts={accounts} onNotice={setNotice} />
      case 'cash.out': return <CashBankPage kind="PAYMENT" scale={scale} accounts={accounts} onNotice={setNotice} />
      case 'cash.transfer': return <CashBankPage kind="TRANSFER" scale={scale} accounts={accounts} onNotice={setNotice} />
      case 'cash.reconcile': return <BankMutationsPage scale={scale} accounts={activeAccounts} onNotice={setNotice} />
      case 'cash.history': return <CashBankPage kind="HISTORY" scale={scale} accounts={accounts} onNotice={setNotice} />
      case 'gl.journal': return <JournalPage accounts={activeAccounts} scale={scale} onSubmit={async (input) => { try { await createJournal(input); setNotice('Jurnal berhasil diposting.') } catch (error) { showError(error, setNotice); throw error } }} />
      case 'gl.account': return <AccountsPage accounts={accounts} scale={scale} onCreate={accountCreate} onUpdate={accountUpdate} onStatusChange={accountStatus} onDelete={accountDelete} />
      case 'gl.ledger': case 'reports.ledger': return <LedgerPage />
      case 'sales.receipt': return <OperationsPage focus="receipt" accounts={activeAccounts} scale={scale} onNotice={setNotice} />
      case 'purchase.payment': return <OperationsPage focus="payment" accounts={activeAccounts} scale={scale} onNotice={setNotice} />
      case 'sales.customer': return <OperationsPage focus="customer" accounts={activeAccounts} scale={scale} onNotice={setNotice} />
      case 'purchase.vendor': return <OperationsPage focus="vendor" accounts={activeAccounts} scale={scale} onNotice={setNotice} />
      case 'reports.aging': return <OperationsPage focus="aging" accounts={activeAccounts} scale={scale} onNotice={setNotice} />
      case 'sales.quote': return <DocumentsPage accounts={activeAccounts} documentType="SALES_QUOTE" scale={scale} onNotice={setNotice} />
      case 'sales.order': return <DocumentsPage accounts={activeAccounts} documentType="SALES_ORDER" scale={scale} onNotice={setNotice} />
      case 'sales.delivery': return <DocumentsPage accounts={activeAccounts} documentType="DELIVERY" scale={scale} onNotice={setNotice} />
      case 'sales.invoice': return <DocumentsPage accounts={activeAccounts} documentType="SALES_INVOICE" scale={scale} onNotice={setNotice} />
      case 'sales.return': return <DocumentsPage accounts={activeAccounts} documentType="SALES_RETURN" scale={scale} onNotice={setNotice} />
      case 'purchase.requisition': return <DocumentsPage accounts={activeAccounts} documentType="PURCHASE_REQUISITION" scale={scale} onNotice={setNotice} />
      case 'purchase.order': return <DocumentsPage accounts={activeAccounts} documentType="PURCHASE_ORDER" scale={scale} onNotice={setNotice} />
      case 'purchase.receipt': return <DocumentsPage accounts={activeAccounts} documentType="GOODS_RECEIPT" scale={scale} onNotice={setNotice} />
      case 'purchase.invoice': return <DocumentsPage accounts={activeAccounts} documentType="PURCHASE_INVOICE" scale={scale} onNotice={setNotice} />
      case 'purchase.return': return <DocumentsPage accounts={activeAccounts} documentType="PURCHASE_RETURN" scale={scale} onNotice={setNotice} />
      case 'inventory.opening': return <DocumentsPage accounts={activeAccounts} stock="opening" scale={scale} onNotice={setNotice} />
      case 'inventory.adjustment': return <DocumentsPage accounts={activeAccounts} stock="adjust" scale={scale} onNotice={setNotice} />
      case 'inventory.transfer': return <DocumentsPage accounts={activeAccounts} stock="transfer" scale={scale} onNotice={setNotice} />
      case 'inventory.opnameresult': return <DocumentsPage accounts={activeAccounts} stock="opname" scale={scale} onNotice={setNotice} />
      case 'inventory.stockbywarehouse': return <DocumentsPage accounts={activeAccounts} stock="balance" scale={scale} onNotice={setNotice} />
      case 'inventory.category': return <ItemMasterPage kind="category" accounts={activeAccounts} onNotice={setNotice} />
      case 'inventory.brand': return <ItemMasterPage kind="brand" accounts={activeAccounts} onNotice={setNotice} />
      case 'inventory.item': return <ProductsPage focus="item" accounts={activeAccounts} onNotice={setNotice} />
      case 'inventory.warehouse': return <ProductsPage focus="warehouse" accounts={activeAccounts} onNotice={setNotice} />
      case 'inventory.unit': return <ProductsPage focus="unit" accounts={activeAccounts} onNotice={setNotice} />
      case 'inventory.joborder': case 'inventory.material': case 'inventory.rollover':
        return <ModulePage kind="manufacturing" scale={scale} accounts={activeAccounts} onNotice={setNotice} />
      case 'fa.asset': return <AssetsPage scale={scale} accounts={activeAccounts} onNotice={setNotice} />
      case 'tax.indonesia': return <TaxSettingsPage scale={scale} onNavigate={open} onNotice={setNotice} />
      case 'tax.sptppn': return <VatPage scale={scale} onNotice={setNotice} />
      case 'tax.withholding': return <WithholdingPage accounts={activeAccounts} scale={scale} onNotice={setNotice} />
      case 'tax.fiscal': return <FiscalPage accounts={activeAccounts} scale={scale} onNotice={setNotice} />
      case 'tax.payroll': return <ModulePage kind="payroll" scale={scale} accounts={activeAccounts} onNotice={setNotice} />
      case 'reports.list': return <ReportsPage />
      case 'system.notification': return <NotificationsPage onNavigate={open} />
      case 'system.help': return <HelpPage />
      default: return <ScaffoldPage pageKey={key} />
    }
  }

  return (
    <AccessProvider profile={profile}>
      <TaxModulesProvider organizationId={profile.organization_id}>
      <NotificationProvider onboarding={onboarding}>
        <Shell tabs={tabs} active={active} onOpen={open} onClose={close} onActivate={setActive} onReorder={reorder} profile={profile} onLogout={logout} billing={<BillingWidget profile={profile} />}>
          {notice && <div className="toast" role="status"><span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Tutup notifikasi"><Icon name="close" className="size-4" /></button></div>}
          {tabs.map((tab) => (
            <TabPanel key={tab.key} tabKey={tab.key} hidden={tab.key !== active} setDirty={setDirty} rename={rename}>{render(tab.key)}</TabPanel>
          ))}
        </Shell>
      </NotificationProvider>
      </TaxModulesProvider>
    </AccessProvider>
  )
}

/**
 * Satu panel tab: menegakkan RBAC halaman (§3.5) dan menyediakan wewenang
 * tulis bagi komponen daftar bersama di dalamnya.
 */
function TabPanel({ tabKey, hidden, setDirty, rename, children }: { tabKey: PageKey; hidden: boolean; setDirty: (key: PageKey, dirty: boolean) => void; rename: (key: PageKey, label: string) => void; children: ReactNode }) {
  // Harus stabil: handle baru di tiap render membuat efek di useTabHandle
  // mengganti label tab bolak-balik tanpa henti.
  const handle = useMemo(() => ({
    setDirty: (dirty: boolean) => setDirty(tabKey, dirty),
    rename: (label: string) => rename(tabKey, label),
    restore: () => rename(tabKey, tileOf(tabKey).label),
  }), [tabKey, setDirty, rename])
  const { can, canCrud, role } = useAccess()
  const tile = tileOf(tabKey)
  return (
    <TabContext.Provider value={handle}>
    <div className="tab-panel" hidden={hidden}>
      <WriteAccessProvider value={{ create: canCrud(tile.write, 'create'), update: canCrud(tile.write, 'update'), delete: canCrud(tile.write, 'delete') }}>
        {can(tile.view) ? children : <AccessDeniedPage tile={tile} role={role} />}
      </WriteAccessProvider>
    </div>
    </TabContext.Provider>
  )
}

function showError(error: unknown, setNotice: (message: string) => void) {
  if (error instanceof AxiosError) {
    const body = error.response?.data as ApiEnvelope<unknown> | undefined
    setNotice(body?.message || body?.error?.details || 'Permintaan gagal.')
    return
  }
  setNotice('Terjadi kesalahan yang tidak dikenal.')
}
