import { useState } from 'react'
import { Modal } from './Modal'
import { Button } from './ui'

export type OneTimeSecret = { title: string; description: string; values: string[]; codes?: boolean }

/**
 * Kode yang hanya diberikan server satu kali (kode pemulihan, kunci API, token
 * undangan). Dialog ini tidak menutup sendiri: pengguna harus menyatakan
 * kodenya sudah disimpan, karena setelah ditutup tidak bisa dilihat lagi.
 */
export function SecretDialog({ secret, onClose }: { secret: OneTimeSecret | null; onClose: () => void }) {
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no')
  if (!secret) return null
  const close = () => { setCopied('no'); onClose() }

  async function copy() {
    try { await navigator.clipboard.writeText(secret!.values.join('\n')); setCopied('yes') } catch { setCopied('failed') }
  }

  return (
    <Modal
      open
      title={secret.title}
      description={secret.description}
      onClose={() => undefined}
      dismissible={false}
      footer={<>
        <Button type="button" variant="secondary" icon={copied === 'yes' ? 'check' : 'copy'} onClick={() => void copy()}>{copied === 'yes' ? 'Tersalin' : 'Salin'}</Button>
        <Button type="button" onClick={close}>Sudah saya simpan</Button>
      </>}
    >
      <div className={secret.codes ? 'secret-list is-codes' : 'secret-list'}>
        {secret.values.map((value) => <code key={value}>{value}</code>)}
      </div>
      <p className="field-hint mt-3" role="status">
        {copied === 'failed' ? 'Peramban menolak menyalin. Pilih teksnya lalu salin manual.' : 'Setelah dialog ini ditutup, kode tidak bisa ditampilkan lagi.'}
      </p>
    </Modal>
  )
}
