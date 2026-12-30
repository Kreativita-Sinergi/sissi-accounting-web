import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, MotionConfig, useInView, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, useVelocity, type MotionValue } from 'motion/react'
import { SissiScene } from '../components/SissiScene'
import { Icon, type IconName } from '../components/Icon'
import './landing.css'

type LandingPageProps = { onLogin: () => void; onRegister: () => void; onSubscribe: () => void }
const ease = [0.22, 1, 0.36, 1] as const

function Reveal({ children, className = '', delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduced = useReducedMotion()
  return <motion.div className={className} initial={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: reduced ? 0 : 0.75, ease, delay: reduced ? 0 : delay }}>{children}</motion.div>
}

function Action({ children, onClick, secondary = false, compact = false }: { children: ReactNode; onClick: () => void; secondary?: boolean; compact?: boolean }) {
  const reduced = useReducedMotion()
  return <motion.button type="button" className={`landing-button${secondary ? ' secondary' : ''}${compact ? ' compact' : ''}`} onClick={onClick} whileHover={reduced ? undefined : { y: -2 }} whileTap={reduced ? undefined : { scale: 0.98 }} transition={{ type: 'spring', stiffness: 400, damping: 28 }}>{children}</motion.button>
}

function VelocityStrip({ velocity }: { velocity: MotionValue<number> }) {
  const host = useRef<HTMLDivElement>(null)
  const visible = useInView(host, { margin: '80px' })
  const reduced = useReducedMotion()
  const x = useMotionValue(0)
  const skew = useTransform(velocity, [-1, 0, 1], [1.4, 0, -1.4])
  useEffect(() => {
    if (reduced || !visible) return
    let frame = 0
    let last = 0
    const group = host.current?.querySelector<HTMLElement>('.velocity-group')
    let width = group?.offsetWidth ?? 1
    const resize = new ResizeObserver(() => { width = group?.offsetWidth ?? 1 })
    if (group) resize.observe(group)
    const render = (time: number) => {
      const step = last ? Math.min(time - last, 40) / 1000 : 0
      last = time
      const next = x.get() - step * (18 + Math.abs(velocity.get()) * 90)
      x.set(((next % width) - width) % width)
      frame = requestAnimationFrame(render)
    }
    const resume = () => { last = 0; if (!frame && !document.hidden) frame = requestAnimationFrame(render) }
    const stop = () => { cancelAnimationFrame(frame); frame = 0 }
    const onVisibility = () => { if (document.hidden) stop(); else resume() }
    resume(); document.addEventListener('visibilitychange', onVisibility)
    return () => { stop(); resize.disconnect(); document.removeEventListener('visibilitychange', onVisibility) }
  }, [reduced, visible, velocity, x])
  const labels = ['Penjualan', 'Pembelian', 'Kas & Bank', 'Persediaan', 'Aset Tetap', 'Laporan']
  return <div ref={host} className={`velocity-strip${reduced ? ' is-static' : ''}`} aria-label="Modul akuntansi"><motion.div className="velocity-track" style={reduced ? undefined : { x, skewX: skew }}>{[0, 1, 2].map(copy => <div className="velocity-group" key={copy} aria-hidden={copy > 0 ? true : undefined}>{labels.map(label => <span key={label}>{label}<i aria-hidden="true" /></span>)}</div>)}</motion.div></div>
}

const featureGroups = [
  {
    icon: 'reports' as IconName,
    title: 'Laporan yang langsung bisa dibaca',
    description: 'Pantau laba rugi, neraca, arus kas, buku besar, dan neraca saldo dari transaksi yang sama, tanpa menyusun ulang di Excel.',
    items: ['Laba rugi & neraca', 'Arus kas', 'Buku besar & neraca saldo'],
  },
  {
    icon: 'operations' as IconName,
    title: 'Penjualan dan pembelian terhubung',
    description: 'Kelola alur dari penawaran dan pesanan sampai faktur, retur, dan pembayaran, lengkap dengan umur piutang dan utang.',
    items: ['Faktur & pembayaran', 'Piutang dan utang jatuh tempo', 'Pelanggan & pemasok'],
  },
  {
    icon: 'bank' as IconName,
    title: 'Kas dan bank lebih terkendali',
    description: 'Catat uang masuk, uang keluar, dan transfer. Setiap rekening punya saldo dan riwayat mutasinya sendiri.',
    items: ['Kas masuk & keluar', 'Transfer antar rekening', 'Riwayat setiap rekening'],
  },
  {
    icon: 'asset' as IconName,
    title: 'Stok sampai aset tetap',
    description: 'Nilai persediaan, kartu stok, gudang, penyesuaian, dan aset tetap berada dalam satu sistem pembukuan.',
    items: ['Kartu & nilai stok', 'Banyak gudang dan satuan', 'Penyusutan aset tetap'],
  },
  {
    icon: 'compliance' as IconName,
    title: 'Kontrol untuk tim keuangan',
    description: 'Atur peran, persetujuan dokumen, dan verifikasi dua langkah. Setiap perubahan tercatat siapa dan kapan.',
    items: ['Hak akses per peran', 'Persetujuan & log aktivitas', 'Undangan tim'],
  },
  {
    icon: 'project' as IconName,
    title: 'Pajak dan laba per proyek',
    description: 'Lihat laba setiap proyek, siapkan bukti potong PPh, dan buat file untuk diimpor ke Coretax.',
    items: ['Laba per proyek', 'File XML Coretax', 'Kurs mata uang asing'],
  },
]

const faqs = [
  ['Berapa biaya Sissi Accounting?', 'Gratis 30 hari. Setelah itu Rp300.000 per perusahaan per bulan. Tidak ada perpanjangan otomatis, jadi Anda yang memutuskan setiap kali membayar.'],
  ['Apakah harus memakai Sissi Kasir?', 'Tidak. Sissi Accounting bisa dipakai sendiri. Sambungkan ke Sissi Kasir hanya bila perlu.'],
  ['Apakah cocok untuk bisnis Indonesia?', 'Ya. Daftar akun awal, format Rupiah, identitas pajak Indonesia, serta impor dan unduh data lewat Excel sudah tersedia.'],
  ['Bisakah digunakan bersama tim?', 'Bisa. Pemilik dapat mengundang anggota, mengatur peran, mewajibkan verifikasi dua langkah, dan melihat riwayat perubahan.'],
  ['Apakah data saya bisa dibawa keluar?', 'Bisa, kapan saja. Pemilik dapat mengunduh semua data pembukuan dalam satu file Excel, termasuk setelah masa langganan berakhir.'],
  ['Apakah terhubung dengan Coretax?', 'Belum terhubung langsung. Sissi menyiapkan file XML faktur keluaran dan bukti potong PPh sesuai template DJP, lalu Anda yang mengimpor, menandatangani, dan melaporkannya di Coretax. PPh 21, PPh 26, dan transaksi dengan pemungut PPN masih dibuat langsung di Coretax.'],
  ['Bagaimana memindahkan data yang sudah ada?', 'Isi template Excel yang disediakan untuk akun, pelanggan, pemasok, barang, dan saldo awal, lalu unggah di menu Impor Data. Isinya diperiksa dulu sebelum disimpan.'],
]

export function LandingPage({ onLogin, onRegister, onSubscribe }: LandingPageProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [faqOpen, setFaqOpen] = useState<number | null>(0)
  const reduced = useReducedMotion()
  const hero = useRef<HTMLElement>(null)
  const { scrollY, scrollYProgress: pageProgress } = useScroll()
  const velocity = useVelocity(scrollY)
  const speed = useSpring(useTransform(velocity, [-2200, 0, 2200], [-1, 0, 1]), { stiffness: 110, damping: 24 })
  const { scrollYProgress } = useScroll({ target: hero, offset: ['start start', 'end start'] })
  const portraitY = useTransform(scrollYProgress, [0, 1], [0, reduced ? 0 : 36])
  const portraitRotate = useTransform(speed, [-1, 0, 1], reduced ? [0, 0, 0] : [-0.7, 0, 0.7])
  const intro = { hidden: { opacity: reduced ? 1 : 0, y: reduced ? 0 : 24 }, visible: { opacity: 1, y: 0 } }

  useEffect(() => {
    if (!menuOpen) return
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [menuOpen])

  return <MotionConfig reducedMotion="user"><main className="accounting-landing sissi-landing">
    <a className="landing-skip" href="#features">Lompat ke fitur</a>
    <header className="landing-nav">
      <div className="landing-nav-inner">
        <a className="landing-brand" href="#top" aria-label="Sissi Accounting, kembali ke atas"><img src="/brand/sissi-logo.svg" alt="Sissi" width="99" height="32" /><span>Accounting</span></a>
        <nav id="landing-navigation" className={menuOpen ? 'is-open' : ''} aria-label="Navigasi utama">
          {[['#features', 'Fitur'], ['#workflow', 'Cara kerja'], ['#pricing', 'Harga'], ['#faq', 'FAQ']].map(([href, label]) => <a key={href} href={href} onClick={() => setMenuOpen(false)}>{label}</a>)}
        </nav>
        <div className="landing-nav-actions"><button className="landing-link-button" type="button" onClick={onLogin}>Masuk</button><Action compact onClick={onRegister}>Coba gratis</Action><button type="button" className="landing-menu" aria-controls="landing-navigation" aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Icon name={menuOpen ? 'close' : 'grid'} /></button></div>
      </div>
      <motion.div className="reading-progress" style={{ scaleX: pageProgress }} aria-hidden="true" />
    </header>

    <motion.section ref={hero} initial="hidden" animate="visible" transition={{ staggerChildren: reduced ? 0 : 0.11 }} className="landing-hero" id="top">
      <div className="landing-hero-copy">
        <motion.h1 variants={intro} transition={{ duration: 0.8, ease }}>Pembukuan rapi,<br /><span>usaha lebih <em>terarah</em></span></motion.h1>
        <motion.p variants={intro} transition={{ duration: 0.7, ease }} className="landing-lead">Dari transaksi pertama sampai tutup buku. Kelola kas, stok, dan laporan keuangan dalam satu alur yang jelas.</motion.p>
        <motion.div variants={intro} transition={{ duration: 0.7, ease }} className="landing-hero-actions"><Action onClick={onRegister}>Coba gratis 30 hari</Action><Action secondary onClick={() => document.querySelector('#workflow')?.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth' })}>Lihat cara kerja</Action></motion.div>
        <motion.div variants={intro} className="landing-assurances"><span><Icon name="check" /> Semua fitur terbuka</span><span><Icon name="check" /> Tanpa perpanjangan otomatis</span></motion.div>
      </div>
      <motion.figure variants={intro} transition={{ duration: 0.9, ease }} className="landing-people">
        <SissiScene velocity={speed} />
        <motion.img style={{ y: portraitY, rotate: portraitRotate }} src="/brand/accounting-owner.png" alt="Pemilik usaha membawa tablet" fetchPriority="high" width="1024" height="1536" />
        <figcaption><Icon name="journal" /><span>Transaksi tercatat<small>Laporan siap dibaca</small></span><Icon name="check" /></figcaption>
      </motion.figure>
      <div className="hero-bottom"><a href="#features">Lihat semua fitur<Icon name="chevron" /></a></div>
    </motion.section>

    <VelocityStrip velocity={speed} />

    <section className="landing-partners" aria-label="Mitra dan pengguna">
      <Reveal className="landing-partners-inner">
        <div className="landing-partners-copy">
          <p>Dipakai untuk pencatatan transaksi harian hingga penyusunan laporan keuangan bersama konsultan akuntansi dan jasa keuangan.</p>
        </div>
        <div className="landing-partner-showcase">
          <figure className="landing-partner-card">
            <img src="/brand/zirman-logo.png" alt="Zirman, Akuntan & Jasa Keuangan" width="264" height="78" loading="lazy" />
          </figure>
        </div>
      </Reveal>
    </section>

    <section className="landing-section" id="features">
      <Reveal className="landing-section-heading"><div><h2>Satu tempat untuk<br />seluruh pembukuan</h2></div><p>Catat sekali. Transaksi, persediaan, dan laporan memakai data yang sama, tanpa memindahkan angka berulang kali.</p></Reveal>
      <div className="landing-feature-grid">{featureGroups.map((feature, index) => <Reveal className="feature-reveal" delay={(index % 3) * 0.06} key={feature.title}><motion.article whileHover={reduced ? undefined : { y: -3 }} transition={{ type: 'spring', stiffness: 320, damping: 28 }}><div className="feature-card-top"><span className="feature-icon"><Icon name={feature.icon} /></span></div><h3>{feature.title}</h3><p>{feature.description}</p><ul>{feature.items.map(item => <li key={item}><Icon name="check" /><span>{item}</span></li>)}</ul></motion.article></Reveal>)}</div>
    </section>

    <section className="landing-workflow" id="workflow"><div className="landing-section workflow-inner">
      <Reveal className="workflow-intro"><h2>Dari transaksi<br /><span>sampai <em>laporan</em></span></h2><p>Siapkan perusahaan, catat kegiatan usaha, lalu baca hasilnya.</p></Reveal>
      <div className="workflow-steps">{[
        ['journal', 'Siapkan perusahaan', 'Isi profil, tahun buku, dan saldo awal. Ada panduan langkah demi langkah.'],
        ['operations', 'Catat atau impor transaksi', 'Masukkan transaksi harian atau unggah dari Excel. Jurnalnya dibuat otomatis.'],
        ['reports', 'Baca laporannya', 'Laba rugi, neraca, dan arus kas langsung mengikuti transaksi yang sudah dicatat.'],
      ].map(([icon, title, description], index) => <Reveal delay={index * 0.1} key={title}><article className="workflow-step"><div className="workflow-step-number">{index + 1}</div><div><h3>{title}</h3><p>{description}</p></div><Icon name={icon as IconName} className="workflow-step-icon" /></article></Reveal>)}</div>
    </div></section>

    <section className="landing-section integration-section">
      <Reveal className="integration-copy"><h2>Bisa berdiri sendiri,<br />bisa terhubung ke kasir</h2><p>Hubungkan Sissi Kasir saat Anda ingin transaksi penjualan masuk ke pembukuan.</p><ul><li><Icon name="check" /> Anda menentukan akun tujuannya</li><li><Icon name="check" /> Setiap kiriman tercatat</li><li><Icon name="check" /> Tetap bisa mencatat jurnal sendiri</li></ul></Reveal>
      <Reveal className="integration-visual"><a className="integration-node" href="https://kasir.sissi.id/" target="_blank" rel="noreferrer" aria-label="Buka Sissi Kasir"><img src="/brand/sissi-mark.svg" alt="" /><div><strong>Sissi Kasir</strong><small>Transaksi penjualan</small></div></a><div className="integration-connector" aria-hidden="true"><motion.span initial={{ y: -10, opacity: 0 }} whileInView={reduced ? { y: 0, opacity: 1 } : { y: [-10, 10, -10], opacity: [0.3, 1, 0.3] }} viewport={{ amount: 0.5 }} transition={{ duration: 2.8, repeat: reduced ? 0 : Infinity, ease: 'easeInOut' }}><Icon name="chevron" /></motion.span></div><div className="integration-node accounting"><img src="/brand/sissi-mark.svg" alt="" /><div><strong>Sissi Accounting</strong><small>Pembukuan dan laporan</small></div></div></Reveal>
    </section>

    <section className="landing-security"><div className="landing-section security-inner"><Reveal className="security-intro"><h2>Setiap perubahan<br />punya jejak</h2><p>Atur siapa boleh apa, dan lihat siapa mengubah apa.</p></Reveal><div className="security-grid">{[
      ['people', 'Hak akses per peran', 'Setiap orang hanya membuka bagian yang menjadi tugasnya.'],
      ['journal', 'Log aktivitas', 'Siapa mengubah apa dan kapan, tidak bisa dihapus.'],
      ['compliance', 'Persetujuan', 'Dokumen bernilai besar bisa wajib disetujui dulu.'],
      ['settings', 'Verifikasi dua langkah', 'Kode tambahan dari ponsel saat masuk.'],
    ].map(([icon, title, description], index) => <Reveal delay={index * 0.05} key={title}><article><Icon name={icon as IconName} /><h3>{title}</h3><p>{description}</p></article></Reveal>)}</div></div></section>

    <section className="landing-section landing-pricing" id="pricing"><Reveal className="pricing-copy"><h2>Satu harga untuk<br />semua fitur</h2><p>Satu langganan untuk satu perusahaan. Coba dulu 30 hari, baru putuskan.</p><div className="pricing-trial-note"><Icon name="check" /><span>30 hari gratis<small>Semua fitur langsung terbuka</small></span></div><div className="pricing-trial-note"><Icon name="check" /><span>Data tetap milik Anda<small>Unduh semuanya ke Excel kapan saja, termasuk setelah berhenti</small></span></div></Reveal><Reveal className="pricing-card"><div className="pricing-card-head"><h3>Sissi Accounting</h3></div><div className="pricing-amount"><strong>Rp300.000</strong><span>/ bulan</span></div><p>Per perusahaan, tanpa tambahan pajak</p><ul>{['Seluruh modul akuntansi dan laporan', 'Pengguna dan hak akses tim', 'Persediaan, aset tetap, dan proyek', 'Bukti potong PPh dan file Coretax', 'Sambungan ke Sissi Kasir bila perlu'].map(item => <li key={item}><Icon name="check" />{item}</li>)}</ul><Action onClick={onSubscribe}>Coba gratis 30 hari</Action><small>Setelah 30 hari dibayar per bulan, tanpa perpanjangan otomatis.</small></Reveal></section>

    <section className="landing-section landing-faq" id="faq"><Reveal><h2>Yang sering<br />ditanyakan</h2></Reveal><Reveal className="faq-list">{faqs.map(([question, answer], index) => <article className={`faq-item${faqOpen === index ? ' is-open' : ''}`} key={question}><h3><button type="button" aria-expanded={faqOpen === index} aria-controls={`faq-answer-${index}`} id={`faq-question-${index}`} onClick={() => setFaqOpen(faqOpen === index ? null : index)}><span>{question}</span><motion.span className="faq-plus" animate={{ rotate: faqOpen === index ? 45 : 0 }} transition={{ duration: reduced ? 0 : 0.25 }} aria-hidden="true">+</motion.span></button></h3><AnimatePresence initial={false}>{faqOpen === index && <motion.div id={`faq-answer-${index}`} role="region" aria-labelledby={`faq-question-${index}`} initial={{ height: reduced ? 'auto' : 0, opacity: reduced ? 1 : 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: reduced ? 'auto' : 0, opacity: 0 }} transition={{ duration: reduced ? 0 : 0.28, ease }}><p>{answer}</p></motion.div>}</AnimatePresence></article>)}</Reveal></section>

    <section className="landing-cta"><Reveal className="landing-section cta-inner"><div><h2>Mulai rapikan<br /><em>pembukuan Anda</em></h2><p>Panduan di dalam aplikasi menemani dari langkah pertama.</p></div><Action onClick={onRegister}>Coba gratis 30 hari</Action></Reveal></section>
    <footer className="landing-section landing-footer"><a className="landing-brand" href="#top"><img src="/brand/sissi-logo.svg" alt="Sissi" width="99" height="32" /><span>Accounting</span></a><p>© {new Date().getFullYear()} PT. Sissi Kreatif Teknologi</p><a href="https://www.sissi.id/" target="_blank" rel="noreferrer">Bagian dari Sissi</a></footer>
  </main></MotionConfig>
}
