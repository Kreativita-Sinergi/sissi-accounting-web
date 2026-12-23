import { useEffect, useRef } from 'react'

const EVENT = 'sissi:ledger-changed'
const MASTER_EVENT = 'sissi:master-changed'

/**
 * Bus perubahan buku besar. Setiap operasi yang memposting jurnal — kas
 * masuk/keluar, transfer kas, jurnal manual, saldo awal, biaya, pelunasan,
 * dokumen penjualan/pembelian, dan mutasi persediaan — memanggil fungsi ini
 * dari lapisan `src/api/`. Karena shell menahan setiap tab tetap ter-mount
 * (§3.4), halaman buku besar dan saldo akun tidak akan pernah memuat ulang
 * dengan sendirinya; sinyal inilah yang membuatnya ikut segar.
 */
export function notifyLedgerChanged() {
  window.dispatchEvent(new Event(EVENT))
}

/** Memuat ulang data halaman setiap kali ada jurnal baru diposting. */
export function useLedgerRefresh(reload: () => void) {
  useRefreshOn(EVENT, reload)
}

/**
 * Bus perubahan data master (barang, satuan, gudang, kontak, proyek). Tab
 * faktur yang sudah terbuka memakainya agar barang yang baru dibuat di tab
 * lain langsung muncul di pilihan tanpa menutup tab.
 */
export function notifyMasterChanged() {
  window.dispatchEvent(new Event(MASTER_EVENT))
}

/** Memuat ulang pilihan data master setiap kali salah satunya berubah. */
export function useMasterRefresh(reload: () => void) {
  useRefreshOn(MASTER_EVENT, reload)
}

function useRefreshOn(name: string, reload: () => void) {
  const latest = useRef(reload)
  useEffect(() => { latest.current = reload }, [reload])
  useEffect(() => {
    const run = () => latest.current()
    window.addEventListener(name, run)
    return () => window.removeEventListener(name, run)
  }, [name])
}
