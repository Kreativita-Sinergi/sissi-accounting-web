import { useEffect, useState, type FormEvent } from 'react'
import { AxiosError } from 'axios'
import { acceptInvitation, clearSession, login, register, requestPasswordReset, resetPassword, saveSession, type AuthSession } from '../api/auth'
import type { ApiEnvelope } from '../types/accounting'
import { Icon } from '../components/Icon'
import { Button } from '../components/ui'
import { FORGOT_PASSWORD_ENABLED, SUPPORT_EMAIL } from '../lib/support'
import './auth.css'

type Mode = 'login' | 'register' | 'invitation' | 'forgot' | 'reset'

const copy: Record<Mode, { title: string; lead: string; submit: string }> = {
  login: { title: 'Masuk ke akun Anda', lead: 'Lanjutkan pembukuan bisnis Anda.', submit: 'Masuk' },
  register: { title: 'Buat akun baru', lead: 'Gratis 30 hari, semua fitur terbuka.', submit: 'Buat akun' },
  invitation: { title: 'Bergabung dengan tim', lead: 'Isi nama dan kata sandi untuk menerima undangan.', submit: 'Terima undangan' },
  forgot: { title: 'Lupa kata sandi', lead: 'Tulis email akun Anda. Kami kirim tautan untuk membuat kata sandi baru.', submit: 'Kirim tautan' },
  reset: { title: 'Buat kata sandi baru', lead: 'Setelah disimpan, semua perangkat yang sedang masuk akan dikeluarkan.', submit: 'Simpan kata sandi' },
}

export function AuthPage({ onAuthenticated, initialMode = 'login', onBack }: { onAuthenticated: (session: AuthSession) => void; initialMode?: 'login' | 'register' | 'reset'; onBack?: () => void }) {
  const invitationToken = new URLSearchParams(window.location.search).get('invite') ?? ''
  // Token reset ada di belakang tanda #, jadi tidak pernah terkirim ke server web.
  const [resetToken] = useState(() => initialMode === 'reset' ? window.location.hash.slice(1) : '')
  const [mode, setMode] = useState<Mode>(invitationToken ? 'invitation' : initialMode === 'reset' && !resetToken ? (FORGOT_PASSWORD_ENABLED ? 'forgot' : 'login') : initialMode)
  const [notice, setNotice] = useState<string | null>(null)
  const [sent, setSent] = useState<'email' | 'unavailable' | null>(null)
  const [linkExpired, setLinkExpired] = useState(false)
  const [organizationName, setOrganizationName] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mfaRequired, setMfaRequired] = useState(false)
  const [mfaCode, setMfaCode] = useState('')

  useEffect(() => { if (resetToken) window.history.replaceState({}, '', '/reset') }, [resetToken])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (loading) return
    setLoading(true)
    setError(null)
    try {
      if (mode === 'forgot') { await requestPasswordReset(email); setSent('email'); return }
      if (mode === 'reset') {
        const result = await resetPassword({ token: resetToken, password })
        clearSession()
        window.history.replaceState({}, '', '/login')
        switchMode('login')
        setEmail(result.email)
        setPassword('')
        setNotice('Kata sandi sudah diganti. Masuk dengan kata sandi baru.')
        return
      }
      const session = mode === 'login'
        ? await login({ email, password, totp_code: mfaCode })
        : mode === 'invitation' ? await acceptInvitation({ token: invitationToken, full_name: fullName, password })
          : await register({ organization_name: organizationName, full_name: fullName, email, password })
      saveSession(session)
      onAuthenticated(session)
    } catch (cause) {
      if (cause instanceof AxiosError) {
        const body = cause.response?.data as ApiEnvelope<unknown> | undefined
        if (body?.error?.code === 'RESET_EMAIL_DISABLED') { setSent('unavailable'); return }
        if (body?.error?.code === 'INVALID_RESET') setLinkExpired(true)
        if (body?.error?.code === 'MFA_REQUIRED') { setMfaRequired(true); setError('Masukkan kode 6 angka dari aplikasi verifikasi Anda.'); return }
        setError(body?.error?.details ?? 'Belum berhasil. Coba lagi sebentar.')
      } else setError('Tidak bisa terhubung ke server. Periksa internet Anda, lalu coba lagi.')
    } finally {
      setLoading(false)
    }
  }

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
    setNotice(null)
    setSent(null)
    setLinkExpired(false)
    setMfaRequired(false)
    setMfaCode('')
    setShowPassword(false)
  }

  return <main className="connect-shell">
    <section className="connect-hero" aria-label="Sissi Accounting">
      <div className="auth-brand"><img src="/brand/sissi-logo-light.svg" alt="Sissi" /><span>Accounting</span></div>
      <div className="auth-story">
        <h1>Pembukuan rapi,<br /><em>bisnis lebih pasti</em></h1>
        <p>Catat transaksi, pantau arus kas, dan lihat laporan keuangan dalam satu tempat.</p>
        <ul className="auth-benefits">{['Jurnal dan laporan yang saling terhubung', 'Akses tim sesuai peran masing-masing', 'Bisa disambungkan ke Sissi Kasir'].map((benefit) => <li key={benefit}><Icon name="check" />{benefit}</li>)}</ul>
      </div>
      <footer><small>© {new Date().getFullYear()} Sissi</small></footer>
    </section>
    <section className="connect-form"><div>
      <div className="auth-mobile-brand"><img src="/brand/sissi-logo.svg" alt="Sissi" /><span>Accounting</span></div>
      {onBack && <button className="auth-back" type="button" onClick={onBack}><Icon name="back" />Kembali ke beranda</button>}
      <h2>{sent === 'email' ? 'Periksa email Anda' : sent ? 'Reset lewat email belum aktif' : copy[mode].title}</h2>
      {!sent && <p>{copy[mode].lead}</p>}
      {sent && <div className="auth-sent" role="status">
        {sent === 'email' ? <>
          <p>Bila <strong>{email}</strong> terdaftar, tautan untuk membuat kata sandi baru sudah dikirim. Tautannya berlaku 1 jam.</p>
          <p>Belum masuk setelah beberapa menit? Periksa folder spam, atau pastikan emailnya sama dengan yang dipakai saat mendaftar.</p>
        </> : <>
          <p><strong>Anggota tim:</strong> minta pemilik organisasi membuka Pengaturan, Pengguna, lalu memilih “Buat tautan kata sandi baru” di baris nama Anda.</p>
          <p><strong>Pemilik organisasi:</strong> kirim email ke <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> dari alamat yang terdaftar dan sebutkan nama perusahaan. Tim kami memeriksa identitas Anda, lalu mengirim tautannya.</p>
        </>}
        <button type="button" className="auth-link" onClick={() => switchMode('login')}>Kembali ke halaman masuk</button>
      </div>}
      {(mode === 'login' || mode === 'register') && <div className="auth-tabs" aria-label="Pilihan akses akun"><button type="button" aria-pressed={mode === 'login'} disabled={loading} className={mode === 'login' ? 'active' : ''} onClick={() => switchMode('login')}>Masuk</button><button type="button" aria-pressed={mode === 'register'} disabled={loading} className={mode === 'register' ? 'active' : ''} onClick={() => switchMode('register')}>Daftar akun</button></div>}
      {notice && <div className="auth-notice" role="status"><Icon name="check" />{notice}</div>}
      {!sent && <form className="auth-form" onSubmit={submit} aria-busy={loading}>
        <fieldset disabled={loading}>
          {mode === 'register' && <label htmlFor="auth-organization">Nama perusahaan<input id="auth-organization" name="organization" autoComplete="organization" value={organizationName} onChange={event => setOrganizationName(event.target.value)} placeholder="PT Contoh Sejahtera" required /></label>}
          {(mode === 'register' || mode === 'invitation') && <label htmlFor="auth-name">Nama lengkap<input id="auth-name" name="name" autoComplete="name" value={fullName} onChange={event => setFullName(event.target.value)} placeholder="Nama lengkap Anda" required /></label>}
          {mode !== 'invitation' && mode !== 'reset' && <label htmlFor="auth-email">Email<input id="auth-email" name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email} onChange={event => setEmail(event.target.value)} placeholder="nama@perusahaan.com" required /></label>}
          {mode !== 'forgot' && <label htmlFor="auth-password">{mode === 'reset' ? 'Kata sandi baru' : 'Kata sandi'}<span className="auth-password"><input id="auth-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? undefined : 8} maxLength={72} value={password} onChange={event => setPassword(event.target.value)} placeholder={mode === 'login' ? 'Kata sandi Anda' : 'Buat kata sandi'} aria-describedby={mode !== 'login' ? 'auth-password-help' : undefined} required /><button type="button" aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Tutup' : 'Lihat'}</button></span></label>}
          {FORGOT_PASSWORD_ENABLED && mode === 'login' && <button type="button" className="auth-link auth-forgot" onClick={() => switchMode('forgot')}>Lupa kata sandi?</button>}
          {mode !== 'login' && mode !== 'forgot' && <p id="auth-password-help" className="auth-field-help">Minimal 8 karakter.</p>}
          {mode === 'login' && mfaRequired && <label htmlFor="auth-code">Kode verifikasi<input id="auth-code" name="totp_code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={mfaCode} onChange={event => setMfaCode(event.target.value.replace(/\D/g, ''))} placeholder="6 angka" required /></label>}
        </fieldset>
        {error && <div className="auth-error" role="alert">{error}{FORGOT_PASSWORD_ENABLED && linkExpired && <button type="button" className="auth-link" onClick={() => switchMode('forgot')}>Minta tautan baru</button>}</div>}
        <Button type="submit" disabled={loading}>{loading ? 'Memproses…' : copy[mode].submit}</Button>
        {(mode === 'forgot' || mode === 'reset') && <button type="button" className="auth-link" disabled={loading} onClick={() => switchMode('login')}>Kembali ke halaman masuk</button>}
      </form>}
      <p className="auth-integration-note">Sudah menggunakan <a href="https://kasir.sissi.id/">Sissi Kasir</a>? Akun Sissi Accounting terpisah dari akun kasir.</p>
    </div></section>
  </main>
}
