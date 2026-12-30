import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getTaxModules, type TaxModules } from '../api/tax'
import type { TaxFeature } from './menu'

const EVENT = 'sissi:tax-changed'
const none: TaxModules = { vat: false, withholding: false, fiscal: false }

type TaxModuleState = {
  modules: TaxModules
  loading: boolean
  /** true untuk ubin tanpa syarat pajak, atau bila bagian pajaknya menyala. */
  shows: (feature?: TaxFeature) => boolean
}

const TaxModulesContext = createContext<TaxModuleState>({ modules: none, loading: true, shows: (feature) => !feature })

/** Menjalankan `reload` setiap kali pilihan pajak berubah. */
export function useTaxChange(reload: () => void) {
  const latest = useRef(reload)
  useEffect(() => { latest.current = reload }, [reload])
  useEffect(() => {
    const run = () => latest.current()
    window.addEventListener(EVENT, run)
    return () => window.removeEventListener(EVENT, run)
  }, [])
}

/** Dipanggil setelah pilihan pajak berubah supaya menu dan formulir ikut. */
export function notifyTaxChanged() {
  window.dispatchEvent(new Event(EVENT))
}

export function TaxModulesProvider({ organizationId, children }: { organizationId: string; children: ReactNode }) {
  const [modules, setModules] = useState<TaxModules>(none)
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    void getTaxModules().then(setModules).catch(() => setModules(none)).finally(() => setLoading(false))
  }, [])

  useEffect(() => { load() }, [load, organizationId])
  useTaxChange(load)

  const value = useMemo<TaxModuleState>(() => ({ modules, loading, shows: (feature) => !feature || modules[feature] }), [modules, loading])
  return <TaxModulesContext.Provider value={value}>{children}</TaxModulesContext.Provider>
}

export function useTaxModules() {
  return useContext(TaxModulesContext)
}
