import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AxiosError } from 'axios'
import { createBillingCheckout, getBillingOrder, getSubscription, listBillingOrders, type BillingHistoryOrder, type AccountingSubscription, type BillingCheckout } from '../api/billing'
import { BillingHistory } from './BillingHistory'
import { Icon } from './Icon'
import { Modal } from './Modal'
import { Button, cx } from './ui'
import type { IdentityProfile } from '../api/auth'
import type { ApiEnvelope } from '../types/accounting'

export function BillingWidget({ profile }: { profile: IdentityProfile }) {
  const [open, setOpen] = useState(() => sessionStorage.getItem('open_accounting_billing') === '1' || new URLSearchParams(window.location.search).has('payment'))
  const [subscription, setSubscription] = useState<AccountingSubscription | null>(null)
  const [order, setOrder] = useState<BillingCheckout | null>(null)
  const [history, setHistory] = useState<BillingHistoryOrder[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isOwner = profile.role_code.toUpperCase() === 'OWNER'

  const refreshHistory = useCallback(async () => {
    if (!isOwner) return
    setHistoryLoading(true); setHistoryError(null)
    try {
      const orders = await listBillingOrders()
      setHistory(orders)
      const pending = orders.find((item) => item.status === 'PENDING')
      if (pending) setOrder({ order_id: pending.id, amount: pending.amount, currency: pending.currency, status: pending.status, payment_url: pending.payment_url ?? '', expired_at: pending.expired_at })
      else setOrder((previous) => previous?.status === 'PENDING' ? null : previous)
    } catch { setHistoryError('Riwayat langganan belum dapat dimuat. Silakan muat ulang.') }
    finally { setHistoryLoading(false) }
  }, [isOwner])

  useEffect(() => { if (open) void refreshHistory() }, [open, refreshHistory])

  const refresh = useCallback(async () => {
    if (!isOwner) return
    try { setSubscription(await getSubscription()) }
    catch (cause) { setError(messageOf(cause)) }
  }, [isOwner])

  useEffect(() => {
    if (!isOwner) return
    void refresh()
  }, [isOwner, refresh])

  useEffect(() => {
    if (open) sessionStorage.removeItem('open_accounting_billing')
  }, [open])

  useEffect(() => {
    if (!open || order?.status !== 'PENDING') return
    const timer = window.setInterval(() => {
      void getBillingOrder(order.order_id).then((next) => {
        setOrder(next)
        if (next.status === 'PAID') void refresh()
        if (next.status !== 'PENDING') void refreshHistory()
      }).catch(() => undefined)
    }, 4000)
    return () => window.clearInterval(timer)
  }, [open, order, refresh, refreshHistory])

  if (!isOwner) return null

  async function checkout() {
    setLoading(true); setError(null)
    const paymentWindow = window.open('', '_blank')
    try {
      const next = await createBillingCheckout()
      setOrder(next)
      void refreshHistory()
      if (paymentWindow) {
        paymentWindow.opener = null
        paymentWindow.location.href = next.payment_url
      } else window.location.href = next.payment_url
    } catch (cause) {
      paymentWindow?.close()
      setError(messageOf(cause))
    } finally { setLoading(false) }
  }

  const active = subscription?.status === 'ACTIVE'
  const trial = subscription?.status === 'TRIAL'
  const trialDays = daysRemaining(subscription?.current_period_end)
  const urgent = trial && trialDays <= 7
  const inactive = subscription !== null && !active && !trial
  const chip = active ? `Aktif sampai ${formatShortDate(subscription.current_period_end)}`
    : trial ? `Masa coba ${trialDays} hari lagi`
      : inactive ? 'Perpanjang langganan' : 'Langganan'

  return <>
    <button className={cx('billing-chip', (urgent || inactive) && 'is-urgent')} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" title="Lihat langganan">
      <Icon name={active ? 'check' : 'clock'} /><span className="max-sm:sr-only">{chip}</span>{trial && <span className="sm:hidden" aria-hidden="true">{trialDays} hari</span>}
    </button>
    <Modal
      open={open}
      title="Langganan Sissi Accounting"
      onClose={() => setOpen(false)}
      footer={<Button type="button" disabled={loading || order?.status === 'PENDING'} onClick={() => void checkout()}>{loading ? 'Menyiapkan pembayaran…' : active ? 'Perpanjang 1 bulan' : 'Bayar Rp300.000'}</Button>}
    >
      {trial && <Status tone="warning" title="Masa coba masih berjalan" body={`${trialDays} hari lagi, berakhir ${formatDate(subscription.current_period_end)}.`} />}
      {active && <Status tone="success" title="Langganan aktif" body={`Berlaku sampai ${formatDate(subscription.current_period_end)}.`} />}
      {order?.status === 'PENDING' && <Status tone="warning" title="Menunggu pembayaran" body={<>Selesaikan di halaman pembayaran yang terbuka. <a className="link-button" href={order.payment_url} target="_blank" rel="noreferrer">Buka halaman pembayaran</a></>} />}
      {order?.status === 'PAID' && <Status tone="success" title="Pembayaran berhasil" body="Masa aktif perusahaan sudah diperbarui." />}
      {error && <p className="modal-error" role="alert">{error}</p>}
      <div className="billing-price"><strong>Rp300.000</strong><span>per bulan, untuk satu perusahaan</span></div>
      <p className="billing-description">Tidak diperpanjang otomatis dan tidak ditambah pajak. Status diperbarui sendiri setelah pembayaran dikonfirmasi.</p>
      <ul className="billing-includes">
        {['Semua modul Accounting', 'Akun tim dan pengaturan hak akses', 'Laporan, unduhan data, dan log aktivitas', 'Sambungan ke Sissi Kasir bila dibutuhkan'].map((item) => <li key={item}><Icon name="check" />{item}</li>)}
      </ul>
      <BillingHistory orders={history} loading={historyLoading} error={historyError} onRefresh={() => void refreshHistory()} />
    </Modal>
  </>
}

function Status({ tone, title, body }: { tone: 'success' | 'warning'; title: string; body: ReactNode }) {
  return <div className={`notice is-${tone}`} role="status"><Icon name={tone === 'success' ? 'check' : 'clock'} /><div><strong>{title}</strong><p>{body}</p></div></div>
}

function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(new Date(value))
}

function formatShortDate(value: string | null | undefined) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(new Date(value))
}

function daysRemaining(value: string | null | undefined) {
  if (!value) return 0
  return Math.max(0, Math.ceil((new Date(value).getTime() - Date.now()) / 86_400_000))
}

function messageOf(cause: unknown) {
  if (cause instanceof AxiosError) {
    const body = cause.response?.data as ApiEnvelope<unknown> | undefined
    return body?.error?.details ?? 'Pembayaran belum dapat diproses. Coba lagi.'
  }
  return 'Pembayaran belum dapat diproses. Coba lagi.'
}
