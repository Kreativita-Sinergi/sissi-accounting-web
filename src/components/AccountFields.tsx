import { useEffect, useMemo, useRef, useState } from 'react'
import type { Account, AccountType } from '../types/accounting'
import { checkAccount, suggestAccountCode } from '../lib/accountNumber'
import { toAccountOptions } from '../lib/accounts'
import { AccountSelect } from './AccountSelect'
import { FieldHint } from './FieldHint'
import { accountTypes } from '../lib/accountTypes'

/**
 * Isian akun: tipe dan induk lebih dulu, karena keduanya menentukan nomor yang
 * disarankan. Nomor yang sudah diketik sendiri tidak ditimpa lagi oleh saran.
 */
export function AccountFields({ accounts, editing }: { accounts: Account[]; editing: Account | null }) {
  const locked = editing?.is_system ?? false
  const [type, setType] = useState<AccountType>(editing?.type ?? 'ASSET')
  const [parentId, setParentId] = useState(editing?.parent_id ?? '')
  const [typedCode, setTypedCode] = useState<string | null>(editing?.code ?? null)
  const [name, setName] = useState(editing?.name ?? '')
  const codeRef = useRef<HTMLInputElement>(null)

  const suggested = useMemo(() => suggestAccountCode(accounts, type, parentId || null), [accounts, type, parentId])
  const code = typedCode ?? suggested
  const check = useMemo(() => checkAccount(accounts, { id: editing?.id, code, name, type }), [accounts, editing, code, name, type])
  const parents = accounts.filter((account) => account.id !== editing?.id && account.type === type && account.is_active)

  // Peramban ikut menahan tombol simpan selama nomornya masih kembar.
  useEffect(() => { codeRef.current?.setCustomValidity(check.codeError ?? '') }, [check.codeError])

  return <>
    <div className="form-row">
      <label>Tipe akun
        <select name="type" value={type} disabled={locked} onChange={(event) => { setType(event.target.value as AccountType); setParentId('') }}>
          {accountTypes.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <div className="field">
        <span>Akun induk (opsional)</span>
        <AccountSelect
          key={type}
          name="parent_id"
          value={parentId}
          onChange={setParentId}
          disabled={locked}
          options={toAccountOptions(parents)}
          placeholder="Tanpa akun induk"
          emptyOptionLabel="Tanpa akun induk"
          ariaLabel="Akun induk"
        />
      </div>
    </div>

    <div className="account-identity">
      <label>Nomor akun
        <input
          ref={codeRef} name="code" className="mono" value={code} maxLength={30} required autoComplete="off" spellCheck={false}
          readOnly={locked} aria-invalid={Boolean(check.codeError)} aria-describedby="account-code-hint"
          onChange={(event) => setTypedCode(event.target.value)}
        />
        <FieldHint id="account-code-hint" tone={check.codeError ? 'error' : check.codeWarning ? 'warning' : 'neutral'}>
          {check.codeError
            ? <>{check.codeError} {suggested && <button type="button" className="link-button" onClick={() => setTypedCode(null)}>Pakai {suggested}</button>}</>
            : check.codeWarning ?? (typedCode === null ? 'Nomor kosong berikutnya, boleh diganti.' : locked ? 'Nomor akun sistem tidak bisa diubah.' : 'Belum dipakai akun lain.')}
        </FieldHint>
      </label>
      <label>Nama akun
        <input name="name" value={name} maxLength={255} required placeholder="Contoh: Bank BCA Operasional" autoComplete="off" aria-describedby="account-name-hint" onChange={(event) => setName(event.target.value)} />
        <FieldHint id="account-name-hint" tone={check.nameWarning ? 'warning' : 'neutral'}>
          {check.nameWarning ?? 'Nama yang tampil di jurnal dan laporan.'}
        </FieldHint>
      </label>
    </div>

    <div className="account-preview" aria-live="polite">
      <span>Tampil sebagai</span>
      <strong><span className="mono">{code || '…'}</span> · {name.trim() || 'Nama akun'}</strong>
    </div>

    <details className="form-more" open={Boolean(editing?.cash_flow_category) || undefined}>
      <summary>Pengaturan lain</summary>
      <div className="form-row">
        <label>Saldo normal
          <select name="normal_balance" defaultValue={editing?.normal_balance ?? ''} disabled={locked}>
            <option value="">Sesuai tipe akun</option>
            <option value="DEBIT">Debit</option>
            <option value="CREDIT">Kredit{type === 'ASSET' ? ' (misalnya akumulasi penyusutan)' : ''}</option>
          </select>
        </label>
        <label>Kelompok arus kas
          <select name="cash_flow_category" defaultValue={editing?.cash_flow_category ?? ''}>
            <option value="">Otomatis dari transaksinya</option>
            {type === 'ASSET' && <option value="CASH">Kas dan setara kas</option>}
            <option value="OPERATING">Operasi</option>
            <option value="INVESTING">Investasi</option>
            <option value="FINANCING">Pendanaan</option>
            <option value="NON_CASH">Nonkas</option>
          </select>
        </label>
      </div>
    </details>
  </>
}
