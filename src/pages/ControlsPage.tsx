import { useEffect, useState } from 'react'
import {
  confirmMFA, createAPIKey, createInvitation, createMemberPasswordReset, createWebhook, decideApproval, deleteApprovalPolicy,
  deleteSequence, deleteWebhook, getSecurity, listAPIKeys, listApprovalPolicies, listApprovals,
  listInvitations, listMembers, listRoles, listSequences, listWebhooks, revokeAPIKey, saveApprovalPolicy,
  saveSecurity, saveSequence, setMemberActive, setMemberRole, setWebhookActive, setupMFA, updateWebhook,
} from '../api/operations'
import type { IdentityProfile } from '../api/auth'
import { Badge, Button, PageHeader, MoneyInput } from '../components/ui'
import { AddButton, DataTable, StatusPill, TablePanel, type Column } from '../components/DataTable'
import { ConfirmDialog, FormModal, messageOf, useConfirm } from '../components/Modal'
import { useAccess } from '../lib/rbac'
import type { APIKey, Approval, ApprovalPolicy, DocumentSequence, Invitation, OrganizationMember, OrganizationRole, SecuritySettings, Webhook } from '../types/operations'
import { formatDate, formatMinor, fromMinor } from '../lib/money'
import { conditionModeLabel, documentTypeLabel, documentTypeLabels, requestStatusLabel, resetPolicyLabel, roleLabel as defaultRoleLabel } from '../lib/labels'
import { SecretDialog, type OneTimeSecret } from '../components/SecretDialog'
import { Icon } from '../components/Icon'

const documentTypes = Object.keys(documentTypeLabels)

type ControlsFocus = 'user' | 'role' | 'numbering' | 'integration'
const pageCopy: Record<ControlsFocus, { title: string; description: string }> = {
  user: { title: 'Pengguna', description: 'Anggota tim, undangan, dan keamanan masuk.' },
  role: { title: 'Peran & persetujuan', description: 'Peran di perusahaan ini dan dokumen yang perlu disetujui sebelum diproses.' },
  numbering: { title: 'Penomoran', description: 'Awalan dan jumlah angka pada nomor dokumen.' },
  integration: { title: 'Integrasi', description: 'Sambungkan aplikasi lain ke pembukuan Anda. Bagian ini untuk tim teknis.' },
}

export function ControlsPage({ focus, profile, scale, onNotice }: { focus: ControlsFocus; profile: IdentityProfile; scale: number; onNotice: (value: string) => void }) {
  const { isSuperAdmin, role: currentRole } = useAccess()
  const [security, setSecurity] = useState<SecuritySettings | null>(null)
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [members, setMembers] = useState<OrganizationMember[]>([])
  const [approvals, setApprovals] = useState<Approval[]>([])
  const [sequences, setSequences] = useState<DocumentSequence[]>([])
  const [keys, setKeys] = useState<APIKey[]>([])
  const [webhooks, setWebhooks] = useState<Webhook[]>([])
  const [policies, setPolicies] = useState<ApprovalPolicy[]>([])
  const [roles, setRoles] = useState<OrganizationRole[]>([])
  const [roleEditor, setRoleEditor] = useState<OrganizationMember | null>(null)
  const [loading, setLoading] = useState(true)
  const [secret, setSecret] = useState<OneTimeSecret | null>(null)
  const [mfaError, setMfaError] = useState<string | null>(null)

  const [mfaSecret, setMfaSecret] = useState('')
  const [mfaCode, setMfaCode] = useState('')
  const [mfaLoading, setMfaLoading] = useState(false)

  const [securityOpen, setSecurityOpen] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [keyOpen, setKeyOpen] = useState(false)
  const [sequenceEditor, setSequenceEditor] = useState<{ sequence: DocumentSequence | null } | null>(null)
  const [policyEditor, setPolicyEditor] = useState<{ policy: ApprovalPolicy | null } | null>(null)
  const [webhookEditor, setWebhookEditor] = useState<{ webhook: Webhook | null } | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const memberStatus = useConfirm<OrganizationMember>()
  const passwordReset = useConfirm<OrganizationMember>()
  const keyRevoke = useConfirm<APIKey>()
  const webhookStatus = useConfirm<Webhook>()
  const webhookRemoval = useConfirm<Webhook>()
  const sequenceRemoval = useConfirm<DocumentSequence>()
  const policyStatus = useConfirm<ApprovalPolicy>()
  const policyRemoval = useConfirm<ApprovalPolicy>()
  const decision = useConfirm<{ approval: Approval; verdict: 'APPROVED' | 'REJECTED' }>()

  async function refresh() {
    // Tiap bagian dimuat sendiri: satu yang ditolak tidak mengosongkan yang lain.
    const take = async <T,>(request: Promise<T>, apply: (value: T) => void) => { try { const value = await request; if (value) apply(value) } catch { /* bagian ini tidak boleh dilihat peran ini */ } }
    await Promise.all([
      take(getSecurity(), setSecurity), take(listInvitations(), setInvitations), take(listMembers(), setMembers),
      take(listApprovals(), setApprovals), take(listSequences(), setSequences), take(listAPIKeys(), setKeys),
      take(listWebhooks(), setWebhooks), take(listApprovalPolicies(), setPolicies), take(listRoles(), setRoles),
    ])
    setLoading(false)
  }

  /** Label peran diambil dari katalog RBAC backend, bukan ditulis ulang di web. */
  function roleLabel(code: string) {
    return roles.find((role) => role.code === code)?.label ?? defaultRoleLabel(code)
  }
  useEffect(() => { void refresh() }, [])

  /** save funnels every modal submit through one busy, error, and refresh path. */
  async function save(action: () => Promise<unknown>, success: string | ((result: unknown) => string | OneTimeSecret), done: () => void) {
    setSaving(true)
    setFormError(null)
    try {
      const result = await action()
      await refresh()
      done()
      const outcome = typeof success === 'function' ? success(result) : success
      if (typeof outcome === 'string') onNotice(outcome)
      else setSecret(outcome)
    } catch (error) {
      setFormError(messageOf(error))
    } finally {
      setSaving(false)
    }
  }

  async function prepareMFA() {
    setMfaLoading(true); setMfaError(null)
    try {
      const value = await setupMFA(profile.email)
      setMfaSecret(value.secret)
      setMfaCode('')
    } catch (error) { setMfaError(messageOf(error)) } finally { setMfaLoading(false) }
  }

  async function activateMFA() {
    if (!/^\d{6}$/.test(mfaCode)) return
    setMfaLoading(true); setMfaError(null)
    try {
      const value = await confirmMFA(mfaCode)
      setMfaSecret(''); setMfaCode('')
      setSecret({ title: 'Simpan kode pemulihan', description: 'Verifikasi dua langkah sudah aktif. Kalau ponsel Anda hilang, masuk memakai salah satu kode ini. Tiap kode hanya bisa dipakai sekali.', values: value.recovery_codes, codes: true })
    } catch (error) { setMfaError(messageOf(error, 'Kode tidak cocok. Coba kode terbaru dari aplikasi.')) } finally { setMfaLoading(false) }
  }

  const editingSequence = sequenceEditor?.sequence ?? null
  const editingPolicy = policyEditor?.policy ?? null
  const editingWebhook = webhookEditor?.webhook ?? null
  const pendingApprovals = approvals.filter((approval) => approval.status === 'PENDING').length

  const memberColumns: Array<Column<OrganizationMember>> = [
    { header: 'Anggota', sortValue: (member) => member.full_name, cell: (member) => <><strong>{member.full_name}</strong><small className="block">{member.email}</small></> },
    {
      header: 'Peran',
      sortValue: (member) => member.role_code,
      cell: (member) => <span className="flex items-center gap-2">
        <span className="type-tag">{roleLabel(member.role_code)}</span>
        {member.role_code === 'OWNER' && <Badge tone="info">Akses penuh</Badge>}
      </span>,
    },
    { header: 'Status', sortValue: (member) => member.is_active ? 1 : 0, cell: (member) => <StatusPill active={member.is_active} /> },
  ]

  const roleColumns: Array<Column<OrganizationRole>> = [
    {
      header: 'Peran',
      sortValue: (role) => role.label,
      cell: (role) => <span className="flex items-center gap-2">
        <strong>{role.label}</strong>
        {role.is_super_admin && <Badge tone="info">Akses penuh</Badge>}
        {role.code === currentRole?.code && <Badge tone="success">Peran Anda</Badge>}
      </span>,
    },
    { header: 'Keterangan', cell: (role) => role.is_super_admin ? 'Semua modul, termasuk pengaturan, pengguna, dan langganan.' : 'Bisa memakai semua modul. Batasi lewat menu Hak Akses.' },
    { header: 'Anggota', align: 'right', width: '100px', sortValue: (role) => members.filter((member) => member.role_code === role.code).length, cell: (role) => members.filter((member) => member.role_code === role.code).length },
  ]

  const invitationColumns: Array<Column<Invitation>> = [
    { header: 'Email', cell: (invitation) => <strong>{invitation.email}</strong> },
    { header: 'Peran', cell: (invitation) => <span className="type-tag">{roleLabel(invitation.role_code)}</span> },
    { header: 'Berlaku sampai', cell: (invitation) => formatDate(invitation.expires_at) },
    { header: 'Status', cell: (invitation) => <Badge tone={invitation.status === 'PENDING' ? 'warning' : 'success'}>{requestStatusLabel(invitation.status)}</Badge> },
  ]

  const approvalColumns: Array<Column<Approval>> = [
    { header: 'Dokumen', cell: (approval) => <strong>{documentTypeLabel(approval.entity_type)}</strong> },
    { header: 'Nilai', align: 'right', className: 'mono', cell: (approval) => formatMinor(approval.amount_minor, scale) },
    { header: 'Diajukan', cell: (approval) => formatDate(approval.requested_at) },
    { header: 'Status', cell: (approval) => <Badge tone={approval.status === 'APPROVED' ? 'success' : approval.status === 'REJECTED' ? 'neutral' : 'warning'}>{requestStatusLabel(approval.status)}</Badge> },
  ]

  const sequenceColumns: Array<Column<DocumentSequence>> = [
    { header: 'Jenis dokumen', cell: (sequence) => <strong>{documentTypeLabel(sequence.document_type)}</strong> },
    { header: 'Awalan', className: 'mono', cell: (sequence) => sequence.prefix },
    { header: 'Mulai lagi dari 1', cell: (sequence) => <span className="type-tag">{resetPolicyLabel(sequence.reset_policy)}</span> },
    { header: 'Nomor berikut', align: 'right', className: 'mono', cell: (sequence) => String(sequence.next_number).padStart(sequence.padding, '0') },
  ]

  const policyColumns: Array<Column<ApprovalPolicy>> = [
    { header: 'Jenis dokumen', cell: (policy) => <strong>{documentTypeLabel(policy.document_type)}</strong> },
    { header: 'Nilai minimum', align: 'right', className: 'mono', cell: (policy) => formatMinor(policy.minimum_amount_minor, scale) },
    { header: 'Diskon minimum', align: 'right', className: 'mono', cell: (policy) => `${(policy.minimum_discount_basis_points / 100).toLocaleString('id-ID')}%` },
    { header: 'Berlaku bila', cell: (policy) => conditionModeLabel(policy.condition_mode) },
    { header: 'Disetujui oleh', cell: (policy) => roleLabel(policy.approver_role) },
    { header: 'Status', cell: (policy) => <StatusPill active={policy.is_active} /> },
  ]

  const keyColumns: Array<Column<APIKey>> = [
    { header: 'Nama', cell: (key) => <><strong>{key.name}</strong><small className="block mono">{key.key_prefix}…</small></> },
    { header: 'Izin', className: 'mono', cell: (key) => key.permissions.join(', ') },
    { header: 'Dibuat', cell: (key) => formatDate(key.created_at) },
    { header: 'Status', cell: (key) => <StatusPill active={key.is_active} activeLabel="Aktif" inactiveLabel="Dicabut" /> },
  ]

  const webhookColumns: Array<Column<Webhook>> = [
    { header: 'Nama', cell: (webhook) => <><strong>{webhook.name}</strong><small className="block">{webhook.endpoint_url}</small></> },
    { header: 'Kejadian', className: 'mono', cell: (webhook) => webhook.subscribed_events.join(', ') },
    { header: 'Status', cell: (webhook) => <StatusPill active={webhook.is_active} /> },
  ]

  return (
    <section>
      <PageHeader
        title={pageCopy[focus].title}
        description={pageCopy[focus].description}
        action={focus === 'user' ? <AddButton onClick={() => { setInviteOpen(true); setFormError(null) }}>Undang anggota</AddButton>
          : focus === 'numbering' ? <AddButton onClick={() => { setSequenceEditor({ sequence: null }); setFormError(null) }}>Tambah format</AddButton>
            : focus === 'role' ? <AddButton onClick={() => { setPolicyEditor({ policy: null }); setFormError(null) }}>Tambah aturan persetujuan</AddButton> : undefined}
      />

      {focus === 'user' && <>
      <TablePanel
        title="Anggota tim"
        badge={`${members.length} anggota`}
        className="!mt-0"
      >
        <DataTable
          columns={memberColumns}
          rows={members}
          keyOf={(member) => member.user_id}
          loading={loading}
          empty="Belum ada anggota."
          rowActions={isSuperAdmin ? [
            {
              label: 'Ubah peran',
              icon: 'compliance',
              onSelect: (member) => { setRoleEditor(member); setFormError(null) },
              disabled: (member) => member.user_id === profile.user_id && 'Peran Anda sendiri tidak dapat diubah',
            },
            {
              label: 'Buat tautan kata sandi baru',
              icon: 'key',
              onSelect: passwordReset.open,
              disabled: (member) => member.user_id === profile.user_id ? 'Untuk akun sendiri, pakai Lupa kata sandi di halaman masuk' : !member.is_active && 'Aktifkan anggota ini dulu',
            },
            {
              label: (member) => member.is_active ? 'Nonaktifkan' : 'Aktifkan',
              icon: 'power',
              onSelect: memberStatus.open,
              disabled: (member) => member.user_id === profile.user_id && 'Anda tidak dapat menonaktifkan akun sendiri',
            },
          ] : []}
        />
      </TablePanel>

        <TablePanel title="Undangan" badge={`${invitations.length} undangan`}>
          <DataTable columns={invitationColumns} rows={invitations} keyOf={(invitation) => invitation.id} loading={loading} empty="Belum ada undangan." />
        </TablePanel>

        <div className="split-grid mt-4.5">
        <div className="panel form-panel">
          <div className="security-heading">
            <div><h2>Keamanan masuk</h2><p>Berlaku untuk semua anggota tim.</p></div>
            <Badge tone={security?.require_2fa ? 'success' : 'neutral'}>{security?.require_2fa ? 'Dua langkah wajib' : 'Dua langkah opsional'}</Badge>
          </div>
          <div className="stat-strip !mb-0 !grid-cols-2">
            <div><span>Perlu persetujuan di atas</span><strong className="mono">{formatMinor(security?.approval_threshold_minor ?? 0, scale)}</strong></div>
            <div><span>Harus masuk lagi setelah</span><strong>{((security?.session_ttl_minutes ?? 0) / 60).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jam</strong></div>
          </div>
          <div className="security-actions"><Button variant="secondary" icon="edit" onClick={() => { setSecurityOpen(true); setFormError(null) }}>Ubah</Button></div>
        </div>

        <div className="panel mfa-setup">
          <div className="security-heading">
            <div><h2>Verifikasi dua langkah untuk akun saya</h2><p>Selain kata sandi, Anda memasukkan kode dari aplikasi seperti Google Authenticator.</p></div>
            <span className="security-lock"><Icon name="key" className="size-5" /></span>
          </div>
          {mfaError && <p className="modal-error" role="alert">{mfaError}</p>}
          {!mfaSecret ? (
            <div className="mfa-start">
              <p className="!m-0">Pasang dulu di akun Anda sebelum mewajibkannya untuk semua anggota.</p>
              <Button type="button" variant="secondary" disabled={mfaLoading} onClick={() => void prepareMFA()}>{mfaLoading ? 'Menyiapkan…' : 'Mulai pasang'}</Button>
            </div>
          ) : (
            <div className="mfa-flow">
              <div className="mfa-step"><span>1</span><div>
                <strong>Masukkan kunci ini ke aplikasi</strong>
                <p className="secret-value">{mfaSecret}</p>
                <button type="button" className="copy-link" onClick={() => void navigator.clipboard.writeText(mfaSecret).then(() => onNotice('Kunci disalin.'))}>Salin kunci</button>
              </div></div>
              <div className="mfa-step"><span>2</span>
                <label>Masukkan kode 6 digit
                  <input value={mfaCode} onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" />
                  <small>Kode berubah setiap 30 detik.</small>
                </label>
              </div>
              <div className="mfa-confirm">
                <Button type="button" disabled={mfaLoading || !/^\d{6}$/.test(mfaCode)} onClick={() => void activateMFA()}>{mfaLoading ? 'Memverifikasi…' : 'Aktifkan'}</Button>
                <Button type="button" variant="ghost" disabled={mfaLoading} onClick={() => { setMfaSecret(''); setMfaCode('') }}>Batal</Button>
              </div>
            </div>
          )}
        </div>
      </div>
      </>}

      {focus === 'role' && <>
        <TablePanel title="Antrean persetujuan" description="Setujui atau tolak lewat titik tiga di ujung baris." badge={`${pendingApprovals} menunggu`} badgeTone={pendingApprovals > 0 ? 'warning' : 'neutral'} className="!mt-0">
          <DataTable
            columns={approvalColumns}
            rows={approvals}
            keyOf={(approval) => approval.id}
            loading={loading}
            empty="Tidak ada dokumen yang menunggu persetujuan."
            rowActions={[
              { label: 'Setujui', icon: 'check', onSelect: (approval) => decision.open({ approval, verdict: 'APPROVED' }), when: (approval) => approval.status === 'PENDING' },
              { label: 'Tolak', icon: 'close', danger: true, onSelect: (approval) => decision.open({ approval, verdict: 'REJECTED' }), when: (approval) => approval.status === 'PENDING' },
            ]}
          />
        </TablePanel>

      <TablePanel
        title="Aturan persetujuan"
        description="Dokumen yang memenuhi aturan ini harus disetujui sebelum diproses."
        badge={`${policies.length} aturan`}
      >
        <DataTable
          columns={policyColumns}
          rows={policies}
          keyOf={(policy) => policy.id}
          loading={loading}
          empty="Belum ada aturan. Semua dokumen bisa langsung diproses."
          rowActions={[
            { label: 'Ubah', icon: 'edit', onSelect: (policy) => { setPolicyEditor({ policy }); setFormError(null) } },
            { label: (policy) => policy.is_active ? 'Nonaktifkan' : 'Aktifkan', icon: 'power', onSelect: policyStatus.open },
            { label: 'Hapus permanen', icon: 'trash', danger: true, onSelect: policyRemoval.open, disabled: (policy) => policy.is_active && 'Nonaktifkan aturan lebih dulu' },
          ]}
        />
      </TablePanel>

      <TablePanel
        title="Daftar peran"
        badge={`${roles.length} peran`}
      >
        <DataTable columns={roleColumns} rows={roles} keyOf={(role) => role.code} loading={loading} empty="Daftar peran gagal dimuat." />
      </TablePanel>
      </>}

      {focus === 'numbering' && (
      <TablePanel
        title="Format nomor dokumen"
        badge={`${sequences.length} format`}
        className="!mt-0"
      >
        <DataTable
          columns={sequenceColumns}
          rows={sequences}
          keyOf={(sequence) => sequence.id}
          loading={loading}
          empty="Belum ada format khusus. Dokumen memakai penomoran bawaan."
          rowActions={[
            { label: 'Ubah', icon: 'edit', onSelect: (sequence) => { setSequenceEditor({ sequence }); setFormError(null) } },
            { label: 'Hapus', icon: 'trash', danger: true, onSelect: sequenceRemoval.open, disabled: (sequence) => sequence.next_number > 1 && 'Penomoran sudah dipakai dokumen' },
          ]}
        />
      </TablePanel>
      )}

      {focus === 'integration' && (
      <div className="split-grid">
        <TablePanel
          title="Kunci API"
          description="Dipakai server lain untuk mengakses data, bukan untuk login orang."
          badge={`${keys.filter((key) => key.is_active).length} aktif`}
          className="!mt-0"
          action={<Button variant="secondary" icon="plus" onClick={() => { setKeyOpen(true); setFormError(null) }}>Buat kunci</Button>}
        >
          <DataTable
            columns={keyColumns}
            rows={keys}
            keyOf={(key) => key.id}
            loading={loading}
            empty="Belum ada kunci API."
            rowActions={[{ label: 'Cabut kunci', icon: 'trash', danger: true, onSelect: keyRevoke.open, when: (key) => key.is_active }]}
          />
        </TablePanel>

        <TablePanel
          title="Webhook"
          description="Alamat yang diberi tahu saat ada kejadian baru."
          badge={`${webhooks.filter((webhook) => webhook.is_active).length} aktif`}
          className="!mt-0"
          action={<Button variant="secondary" icon="plus" onClick={() => { setWebhookEditor({ webhook: null }); setFormError(null) }}>Tambah webhook</Button>}
        >
          <DataTable
            columns={webhookColumns}
            rows={webhooks}
            keyOf={(webhook) => webhook.id}
            loading={loading}
            empty="Belum ada webhook."
            rowActions={[
              { label: 'Ubah', icon: 'edit', onSelect: (webhook) => { setWebhookEditor({ webhook }); setFormError(null) } },
              { label: (webhook) => webhook.is_active ? 'Nonaktifkan' : 'Aktifkan', icon: 'power', onSelect: webhookStatus.open },
              { label: 'Hapus permanen', icon: 'trash', danger: true, onSelect: webhookRemoval.open, disabled: (webhook) => webhook.is_active && 'Nonaktifkan webhook lebih dulu' },
            ]}
          />
        </TablePanel>
      </div>
      )}

      <SecretDialog secret={secret} onClose={() => setSecret(null)} />

      {/* ---- Security policy modal ---- */}
      <FormModal
        open={securityOpen}
        formKey={String(security?.require_2fa)}
        size="sm"
        title="Keamanan masuk"
        description="Berlaku untuk semua anggota tim."
        submitLabel="Simpan"
        busy={saving}
        error={formError}
        onClose={() => setSecurityOpen(false)}
        onSubmit={(values) => save(
          () => saveSecurity({
            require_2fa: values.get('require_2fa') === 'on',
            approval_threshold: String(values.get('approval_threshold')),
            session_ttl_minutes: Number(values.get('session_ttl_minutes')),
          }),
          'Keamanan masuk diperbarui.',
          () => setSecurityOpen(false),
        )}
      >
        <label className="setting-toggle">
          <input type="checkbox" name="require_2fa" defaultChecked={security?.require_2fa} />
          <span><strong>Wajibkan verifikasi dua langkah</strong><small>Anggota yang belum memasangnya tidak akan bisa masuk.</small></span>
        </label>
        <div className="form-row">
          <label>Perlu persetujuan di atas<MoneyInput name="approval_threshold" defaultValue={String(fromMinor(security?.approval_threshold_minor ?? 0, scale))} required /><small>Isi 0 bila tidak perlu persetujuan.</small></label>
          <label>Harus masuk lagi setelah (menit)<input type="number" min="15" max="43200" name="session_ttl_minutes" defaultValue={security?.session_ttl_minutes ?? 480} required /><small>480 menit sama dengan 8 jam kerja.</small></label>
        </div>
      </FormModal>

      {/* ---- Invitation modal ---- */}
      <FormModal
        open={inviteOpen}
        formKey="invite"
        size="sm"
        title="Undang anggota baru"
        description="Setelah disimpan Anda mendapat tautan untuk dikirim sendiri ke orangnya."
        submitLabel="Buat undangan"
        busy={saving}
        error={formError}
        onClose={() => setInviteOpen(false)}
        onSubmit={(values) => save(
          () => createInvitation({ email: String(values.get('email')), role_code: String(values.get('role_code')) }),
          (result) => ({ title: 'Kirim tautan undangan ini', description: 'Kirim ke orang yang diundang lewat WhatsApp atau email. Siapa pun yang membuka tautan ini bisa bergabung.', values: [`${window.location.origin}/?invite=${encodeURIComponent((result as { invitation_token: string }).invitation_token)}`] }),
          () => setInviteOpen(false),
        )}
      >
        <label>Email<input type="email" name="email" required /></label>
        <label>Peran<select name="role_code" defaultValue="READ_ONLY">{roles.filter((role) => isSuperAdmin || role.code !== 'OWNER').map((role) => <option key={role.code} value={role.code}>{role.label}</option>)}</select></label>
        <p className="field-hint">Izin tiap peran diatur di Pengaturan → Hak Akses.</p>
      </FormModal>

      <ConfirmDialog
        open={passwordReset.target !== null}
        title="Buat tautan kata sandi baru?"
        confirmLabel="Buat tautan"
        busy={passwordReset.busy}
        error={passwordReset.error}
        onClose={passwordReset.close}
        onConfirm={() => passwordReset.run(async (member) => {
          const link = await createMemberPasswordReset(member.user_id)
          setSecret({
            title: `Kirim tautan ini ke ${member.full_name}`,
            description: 'Berlaku 24 jam dan hanya bisa dipakai sekali. Kirim langsung ke orangnya, karena siapa pun yang membukanya bisa mengganti kata sandi akun ini.',
            values: [`${window.location.origin}/reset#${link.reset_token}`],
          })
        })}
        description={<><strong>{passwordReset.target?.full_name}</strong> bisa membuat kata sandi baru lewat tautan ini. Kata sandi lamanya tetap berlaku sampai diganti.</>}
      />

      {/* ---- Member role modal ---- */}
      <FormModal
        open={roleEditor !== null}
        formKey={roleEditor?.user_id ?? 'role'}
        size="sm"
        title={`Ubah peran ${roleEditor?.full_name ?? ''}`}
        description="Berlaku saat anggota itu masuk berikutnya."
        submitLabel="Simpan peran"
        busy={saving}
        error={formError}
        onClose={() => setRoleEditor(null)}
        onSubmit={(values) => save(
          () => setMemberRole(roleEditor!.user_id, String(values.get('role_code'))),
          'Peran anggota diperbarui.',
          () => setRoleEditor(null),
        )}
      >
        <label>Peran
          <select name="role_code" defaultValue={roleEditor?.role_code}>
            {roles.map((role) => <option key={role.code} value={role.code}>{role.label}</option>)}
          </select>
        </label>
        <p className="modal-note">
          Harus selalu ada minimal satu pemilik.
          {roleEditor && <> Peran saat ini: <strong>{roleLabel(roleEditor.role_code)}</strong>.</>}
        </p>
      </FormModal>

      {/* ---- Document sequence modal ---- */}
      <FormModal
        open={sequenceEditor !== null}
        formKey={editingSequence?.id ?? 'new-sequence'}
        size="sm"
        title={editingSequence ? `Ubah nomor ${documentTypeLabel(editingSequence.document_type).toLowerCase()}` : 'Tambah format nomor'}
        description="Satu jenis dokumen punya satu format. Contoh hasil: INV-00001."
        submitLabel="Simpan format"
        busy={saving}
        error={formError}
        onClose={() => setSequenceEditor(null)}
        onSubmit={(values) => save(
          () => saveSequence({
            document_type: String(values.get('document_type')),
            prefix: String(values.get('prefix')),
            padding: Number(values.get('padding')),
            reset_policy: String(values.get('reset_policy')),
          }),
          'Format nomor dokumen diperbarui.',
          () => setSequenceEditor(null),
        )}
      >
        <div className="form-row">
          <label>Jenis dokumen
            <select name="document_type" defaultValue={editingSequence?.document_type} disabled={Boolean(editingSequence)}>
              {documentTypes.map((value) => <option key={value} value={value}>{documentTypeLabel(value)}</option>)}
            </select>
            {editingSequence && <input type="hidden" name="document_type" value={editingSequence.document_type} />}
          </label>
          <label>Awalan<input name="prefix" placeholder="INV" defaultValue={editingSequence?.prefix} required /></label>
        </div>
        <div className="form-row">
          <label>Jumlah angka<input type="number" name="padding" min="1" max="12" defaultValue={editingSequence?.padding ?? 5} /></label>
          <label>Mulai lagi dari 1<select name="reset_policy" defaultValue={editingSequence?.reset_policy ?? 'YEARLY'}>{['YEARLY', 'MONTHLY', 'NEVER'].map((value) => <option key={value} value={value}>{resetPolicyLabel(value)}</option>)}</select></label>
        </div>
      </FormModal>

      {/* ---- Approval policy modal ---- */}
      <FormModal
        open={policyEditor !== null}
        formKey={editingPolicy?.id ?? 'new-policy'}
        title={editingPolicy ? `Ubah aturan ${documentTypeLabel(editingPolicy.document_type).toLowerCase()}` : 'Tambah aturan persetujuan'}
        description="Satu jenis dokumen punya satu aturan. Aturan lama diganti bila disimpan ulang."
        submitLabel="Simpan"
        busy={saving}
        error={formError}
        onClose={() => setPolicyEditor(null)}
        onSubmit={(values) => save(
          () => saveApprovalPolicy({
            document_type: String(values.get('document_type')),
            minimum_amount: String(values.get('minimum_amount')),
            minimum_discount_basis_points: Math.round(Number(values.get('discount_percent')) * 100),
            condition_mode: String(values.get('condition_mode')),
            approver_role: String(values.get('approver_role')),
            is_active: true,
          }),
          'Aturan persetujuan disimpan.',
          () => setPolicyEditor(null),
        )}
      >
        <div className="form-row">
          <label>Jenis dokumen
            <select name="document_type" defaultValue={editingPolicy?.document_type} disabled={Boolean(editingPolicy)}>
              {documentTypes.map((value) => <option key={value} value={value}>{documentTypeLabel(value)}</option>)}
            </select>
            {editingPolicy && <input type="hidden" name="document_type" value={editingPolicy.document_type} />}
          </label>
          <label>Berlaku bila<select name="condition_mode" defaultValue={editingPolicy?.condition_mode ?? 'OR'}>{['OR', 'AND'].map((value) => <option key={value} value={value}>{conditionModeLabel(value)}</option>)}</select></label>
        </div>
        <div className="form-row">
          <label>Nilai minimum<MoneyInput name="minimum_amount" defaultValue={String(fromMinor(editingPolicy?.minimum_amount_minor ?? 0, scale))} required /></label>
          <label>Diskon minimum (%)<input type="number" min="0" max="100" step="0.01" name="discount_percent" defaultValue={(editingPolicy?.minimum_discount_basis_points ?? 0) / 100} /></label>
          <label>Disetujui oleh<select name="approver_role" defaultValue={editingPolicy?.approver_role ?? 'OWNER'}>{['OWNER', 'FINANCE', 'ACCOUNTANT'].map((value) => <option key={value} value={value}>{roleLabel(value)}</option>)}</select></label>
        </div>
      </FormModal>

      {/* ---- API key modal ---- */}
      <FormModal
        open={keyOpen}
        formKey="api-key"
        size="sm"
        title="Buat kunci API"
        description="Kuncinya hanya ditampilkan sekali setelah dibuat."
        submitLabel="Buat kunci"
        busy={saving}
        error={formError}
        onClose={() => setKeyOpen(false)}
        onSubmit={(values) => save(
          () => createAPIKey({
            name: String(values.get('name')),
            permissions: String(values.get('permissions')).split(',').map((value) => value.trim()).filter(Boolean),
          }),
          (result) => ({ title: 'Simpan kunci API ini', description: 'Tempelkan ke aplikasi yang akan disambungkan. Perlakukan seperti kata sandi.', values: [(result as { secret: string }).secret] }),
          () => setKeyOpen(false),
        )}
      >
        <label>Nama<input name="name" placeholder="Integrasi ERP" required /></label>
        <label>Izin<input name="permissions" defaultValue="documents:read,reports:read" required /><small>Pisahkan dengan koma.</small></label>
      </FormModal>

      {/* ---- Webhook modal ---- */}
      <FormModal
        open={webhookEditor !== null}
        formKey={editingWebhook?.id ?? 'new-webhook'}
        size="sm"
        title={editingWebhook ? `Ubah webhook ${editingWebhook.name}` : 'Tambah webhook'}
        description={editingWebhook ? 'Kunci tanda tangannya tidak berubah.' : 'Kunci tanda tangannya hanya ditampilkan sekali setelah dibuat.'}
        submitLabel={editingWebhook ? 'Simpan perubahan' : 'Buat webhook'}
        busy={saving}
        error={formError}
        onClose={() => setWebhookEditor(null)}
        onSubmit={(values) => save(
          () => {
            const input = {
              name: String(values.get('name')),
              endpoint_url: String(values.get('endpoint_url')),
              subscribed_events: String(values.get('events')).split(',').map((value) => value.trim()).filter(Boolean),
            }
            return editingWebhook ? updateWebhook(editingWebhook.id, input) : createWebhook(input)
          },
          (result) => editingWebhook ? 'Webhook berhasil diperbarui.' : { title: 'Simpan kunci tanda tangan ini', description: 'Dipakai aplikasi penerima untuk memastikan kiriman benar dari Sissi Accounting.', values: [(result as { signing_secret: string }).signing_secret] },
          () => setWebhookEditor(null),
        )}
      >
        <label>Nama<input name="name" defaultValue={editingWebhook?.name} required /></label>
        <label>Alamat HTTPS<input type="url" name="endpoint_url" placeholder="https://erp.example.com/hooks/sissi" defaultValue={editingWebhook?.endpoint_url} required /></label>
        <label>Kejadian<input name="events" defaultValue={editingWebhook?.subscribed_events.join(',') ?? 'document.created,journal.posted'} required /><small>Pisahkan dengan koma.</small></label>
      </FormModal>

      {/* ---- Confirm dialogs ---- */}
      <ConfirmDialog
        open={memberStatus.target !== null}
        title={memberStatus.target?.is_active ? 'Nonaktifkan anggota?' : 'Aktifkan anggota?'}
        confirmLabel={memberStatus.target?.is_active ? 'Nonaktifkan' : 'Aktifkan'}
        busy={memberStatus.busy}
        error={memberStatus.error}
        onClose={memberStatus.close}
        onConfirm={() => memberStatus.run((member) => setMemberActive(member.user_id, !member.is_active).then(refresh))}
        description={memberStatus.target?.is_active
          ? <><strong>{memberStatus.target.full_name}</strong> langsung tidak bisa masuk lagi. Riwayat kerjanya tetap ada di Log Aktivitas.</>
          : <><strong>{memberStatus.target?.full_name}</strong> akan kembali dapat masuk dengan peran {roleLabel(memberStatus.target?.role_code ?? '')}.</>}
      />

      <ConfirmDialog
        open={decision.target !== null}
        tone={decision.target?.verdict === 'REJECTED' ? 'danger' : 'neutral'}
        title={decision.target?.verdict === 'APPROVED' ? 'Setujui permintaan?' : 'Tolak permintaan?'}
        confirmLabel={decision.target?.verdict === 'APPROVED' ? 'Setujui' : 'Tolak'}
        busy={decision.busy}
        error={decision.error}
        onClose={decision.close}
        onConfirm={() => decision.run((value) => decideApproval(value.approval.id, value.verdict).then(refresh))}
        description={<>Keputusan atas <strong>{documentTypeLabel(decision.target?.approval.entity_type)}</strong> senilai <strong>{formatMinor(decision.target?.approval.amount_minor ?? 0, scale)}</strong> akan dicatat bersama nama Anda dan tidak dapat diubah.</>}
      />

      <ConfirmDialog
        open={keyRevoke.target !== null}
        tone="danger"
        title="Cabut kunci API?"
        confirmLabel="Cabut kunci"
        busy={keyRevoke.busy}
        error={keyRevoke.error}
        onClose={keyRevoke.close}
        onConfirm={() => keyRevoke.run((key) => revokeAPIKey(key.id).then(refresh))}
        description={<>Kunci <strong>{keyRevoke.target?.name}</strong> langsung berhenti bekerja. Aplikasi yang memakainya perlu kunci baru.</>}
      />

      <ConfirmDialog
        open={sequenceRemoval.target !== null}
        tone="danger"
        title="Hapus format penomoran?"
        confirmLabel="Hapus format"
        busy={sequenceRemoval.busy}
        error={sequenceRemoval.error}
        onClose={sequenceRemoval.close}
        onConfirm={() => sequenceRemoval.run((sequence) => deleteSequence(sequence.id).then(refresh))}
        description={<>Format nomor <strong>{documentTypeLabel(sequenceRemoval.target?.document_type)}</strong> dihapus dan kembali ke penomoran bawaan.</>}
      />

      <ConfirmDialog
        open={policyStatus.target !== null}
        title={policyStatus.target?.is_active ? 'Nonaktifkan aturan?' : 'Aktifkan aturan?'}
        confirmLabel={policyStatus.target?.is_active ? 'Nonaktifkan' : 'Aktifkan'}
        busy={policyStatus.busy}
        error={policyStatus.error}
        onClose={policyStatus.close}
        onConfirm={() => policyStatus.run((policy) => saveApprovalPolicy({
          document_type: policy.document_type,
          minimum_amount: String(policy.minimum_amount_minor),
          minimum_discount_basis_points: policy.minimum_discount_basis_points,
          condition_mode: policy.condition_mode,
          approver_role: policy.approver_role,
          is_active: !policy.is_active,
        }).then(refresh))}
        description={policyStatus.target?.is_active
          ? <><strong>{documentTypeLabel(policyStatus.target.document_type)}</strong> bisa langsung diproses tanpa persetujuan.</>
          : <><strong>{documentTypeLabel(policyStatus.target?.document_type)}</strong> yang memenuhi aturan ini perlu disetujui lagi.</>}
      />

      <ConfirmDialog
        open={policyRemoval.target !== null}
        tone="danger"
        title="Hapus aturan persetujuan?"
        confirmLabel="Hapus permanen"
        busy={policyRemoval.busy}
        error={policyRemoval.error}
        onClose={policyRemoval.close}
        onConfirm={() => policyRemoval.run((policy) => deleteApprovalPolicy(policy.id).then(refresh))}
        description={<>Aturan untuk <strong>{documentTypeLabel(policyRemoval.target?.document_type)}</strong> dihapus permanen. Persetujuan yang sudah tercatat tetap ada.</>}
      />

      <ConfirmDialog
        open={webhookStatus.target !== null}
        title={webhookStatus.target?.is_active ? 'Nonaktifkan webhook?' : 'Aktifkan webhook?'}
        confirmLabel={webhookStatus.target?.is_active ? 'Nonaktifkan' : 'Aktifkan'}
        busy={webhookStatus.busy}
        error={webhookStatus.error}
        onClose={webhookStatus.close}
        onConfirm={() => webhookStatus.run((webhook) => setWebhookActive(webhook.id, !webhook.is_active).then(refresh))}
        description={webhookStatus.target?.is_active
          ? <>Webhook <strong>{webhookStatus.target.name}</strong> berhenti menerima kejadian baru. Kiriman yang masih mengantre tidak dilanjutkan.</>
          : <>Webhook <strong>{webhookStatus.target?.name}</strong> kembali menerima kejadian yang dipilih.</>}
      />

      <ConfirmDialog
        open={webhookRemoval.target !== null}
        tone="danger"
        title="Hapus webhook permanen?"
        confirmLabel="Hapus permanen"
        confirmationWord={webhookRemoval.target?.name}
        confirmationHint={<>Ketik nama webhook <strong>{webhookRemoval.target?.name}</strong> untuk konfirmasi</>}
        busy={webhookRemoval.busy}
        error={webhookRemoval.error}
        onClose={webhookRemoval.close}
        onConfirm={() => webhookRemoval.run((webhook) => deleteWebhook(webhook.id).then(refresh))}
        description={<>Webhook <strong>{webhookRemoval.target?.name}</strong> dan kunci tanda tangannya dihapus permanen.</>}
      />
    </section>
  )
}
