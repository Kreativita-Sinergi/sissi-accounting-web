import { useEffect, useMemo, useRef, useState } from 'react'
import type { Account, BankAccount } from '../types/accounting'
import { checkAccount, nextAccountCode } from '../lib/accountNumber'
import { isCashOrBankAccount, toAccountOptions } from '../lib/accounts'
import { AccountSelect } from './AccountSelect'
import { FieldHint } from './FieldHint'

/**
 * Isian rekening bank. Bawaan: akunnya dibuatkan sekaligus di bawah akun Bank.
 * Menautkan akun yang sudah ada tetap tersedia, tetapi hanya untuk akun yang
 * belum dipakai rekening lain.
 */
export function BankAccountFields({ accounts, banks, editing }: { accounts: Account[]; banks: BankAccount[]; editing: BankAccount | null }) {
  const [name, setName] = useState(editing?.name ?? '')
  const [mode, setMode] = useState<'new' | 'existing'>('new')
  const [typedCode, setTypedCode] = useState<string | null>(null)
  const [accountName, setAccountName] = useState<string | null>(null)
  const codeRef = useRef<HTMLInputElement>(null)

  const parent = accounts.find((account) => account.system_key === 'BANK')
  const suggested = useMemo(() => nextAccountCode(accounts, parent?.code ?? '1010'), [accounts, parent])
  const code = typedCode ?? suggested
  const check = checkAccount(accounts, { code, name: accountName ?? name, type: 'ASSET' })
  useEffect(() => { codeRef.current?.setCustomValidity(check.codeError ?? '') }, [check.codeError, mode])

  const free = accounts.filter((account) => isCashOrBankAccount(account, accounts, banks)
    && account.system_key !== 'CASH' && !banks.some((bank) => bank.account_id === account.id))

  return <>
    <label>Nama rekening<input name="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Contoh: BCA Operasional" required /></label>
    <div className="form-row">
      <label>Nama bank<input name="bank_name" placeholder="Contoh: Bank Central Asia" defaultValue={editing?.bank_name ?? ''} /></label>
      <label>Nomor rekening<input name="account_number" inputMode="numeric" defaultValue={editing?.account_number ?? ''} /></label>
    </div>
    {!editing && (
      <fieldset>
        <legend>Akun di daftar akun</legend>
        <label className="check-row"><input type="radio" name="account_mode" checked={mode === 'new'} onChange={() => setMode('new')} /><span>Buat akun baru untuk rekening ini</span></label>
        {mode === 'new' && (
          <div className="account-identity">
            <label>Nomor akun
              <input ref={codeRef} name="account_code" className="mono" value={code} maxLength={30} required autoComplete="off" aria-invalid={Boolean(check.codeError)} onChange={(event) => setTypedCode(event.target.value)} />
              <FieldHint tone={check.codeError ? 'error' : 'neutral'}>{check.codeError ?? (parent ? `Menjadi bagian dari ${parent.code} · ${parent.name}.` : 'Nomor kosong berikutnya.')}</FieldHint>
            </label>
            <label>Nama akun
              <input name="account_name" value={accountName ?? name} maxLength={255} onChange={(event) => setAccountName(event.target.value)} placeholder="Sama dengan nama rekening" />
              <FieldHint tone={check.nameWarning ? 'warning' : 'neutral'}>{check.nameWarning ?? 'Nama yang tampil di jurnal.'}</FieldHint>
            </label>
          </div>
        )}
        <label className="check-row"><input type="radio" name="account_mode" checked={mode === 'existing'} disabled={free.length === 0} onChange={() => setMode('existing')} /><span>Pakai akun yang sudah ada{free.length === 0 && ' (semua sudah dipakai rekening lain)'}</span></label>
        {mode === 'existing' && (
          <div className="field"><span>Akun</span>
            <AccountSelect name="account_id" required options={toAccountOptions(free)} defaultValue={free[0]?.id ?? ''} ariaLabel="Akun rekening" />
          </div>
        )}
      </fieldset>
    )}
  </>
}
