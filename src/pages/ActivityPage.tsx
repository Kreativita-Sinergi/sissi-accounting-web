import { useCallback, useEffect, useMemo, useState } from 'react'
import { listAuditLogs, listMembers } from '../api/operations'
import type { AuditLog, OrganizationMember } from '../types/operations'
import { activityAction, activityArea, activityFields, isDestructive } from '../lib/activity'
import { PageHeader } from '../components/ui'
import { ListView, type ListColumn } from '../components/ListView'
import { Modal, messageOf } from '../components/Modal'

/** Log Aktivitas: riwayat perubahan data perusahaan. Barisnya tidak bisa diubah. */

function formatMoment(value: string) {
  const moment = new Date(value)
  if (Number.isNaN(moment.getTime())) return value
  return moment.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
}

const summaryOf = (log: AuditLog) => activityFields(log).map(([label, value]) => `${label} ${value}`).join(', ') || '—'

export function ActivityPage() {
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(50)
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [total, setTotal] = useState(0)
  const [members, setMembers] = useState<OrganizationMember[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [detail, setDetail] = useState<AuditLog | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await listAuditLogs(page, size)
      setLogs(result?.items ?? [])
      setTotal(result?.total ?? 0)
      setError(null)
    } catch (caught) {
      setError(messageOf(caught, 'Log aktivitas gagal dimuat.'))
    } finally {
      setLoading(false)
    }
  }, [page, size])

  useEffect(() => { void load() }, [load])

  // Jejak audit hanya menyimpan id pelaku; namanya diambil dari daftar anggota.
  useEffect(() => {
    let cancelled = false
    listMembers()
      .then((value) => { if (!cancelled) setMembers(value ?? []) })
      .catch(() => { if (!cancelled) setMembers([]) })
    return () => { cancelled = true }
  }, [])

  const actorOf = useCallback((log: AuditLog) => {
    if (!log.actor_id) return log.actor_type === 'SYSTEM' ? 'Sistem' : '—'
    const member = members.find((candidate) => candidate.user_id === log.actor_id)
    return member?.full_name || member?.email || log.actor_id.slice(0, 8)
  }, [members])

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    if (!needle) return logs
    return logs.filter((log) =>
      `${actorOf(log)} ${activityAction(log)} ${activityArea(log)} ${summaryOf(log)}`
        .toLowerCase().includes(needle))
  }, [logs, search, actorOf])

  const columns: Array<ListColumn<AuditLog>> = [
    { key: 'time', header: 'Waktu', width: '190px', cell: (log) => formatMoment(log.created_at) },
    { key: 'actor', header: 'Pengguna', width: '200px', cell: (log) => actorOf(log) },
    {
      key: 'action', header: 'Kegiatan', width: '260px',
      cell: (log) => <span className={isDestructive(log) ? 'font-semibold text-red-700' : undefined}>{activityAction(log)}</span>,
    },
    { key: 'entity', header: 'Bagian', width: '180px', cell: (log) => activityArea(log) },
    { key: 'summary', header: 'Rincian', cell: (log) => summaryOf(log) },
  ]

  return (
    <section>
      <PageHeader
        title="Log aktivitas"
        description="Siapa mengubah apa dan kapan. Catatan ini tidak bisa diubah atau dihapus."
      />
      <ListView
        storageKey="activity"
        columns={columns}
        rows={visible}
        keyOf={(log) => log.id}
        loading={loading}
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Cari di halaman ini"
        onRefresh={() => void load()}
        onPrint={() => window.print()}
        rowActions={[{ label: 'Lihat rincian', icon: 'ledger', readOnly: true, onSelect: setDetail }]}
        onRowOpen={setDetail}
        empty={error ?? 'Belum ada aktivitas yang tercatat.'}
        server={{
          total,
          page,
          size,
          sort: null,
          order: 'desc',
          onChange: (next) => { setPage(next.page); setSize(next.size) },
        }}
      />

      <ActivityDetail log={detail} actor={detail ? actorOf(detail) : ''} onClose={() => setDetail(null)} />
    </section>
  )
}

function ActivityDetail({ log, actor, onClose }: { log: AuditLog | null; actor: string; onClose: () => void }) {
  if (!log) return null
  return (
    <Modal open size="sm" title={activityAction(log)} description={formatMoment(log.created_at)} onClose={onClose}>
      <div className="table-wrap">
        <table>
          <tbody>
            <tr><td>Dilakukan oleh</td><td>{actor}</td></tr>
            <tr><td>Bagian</td><td>{activityArea(log)}</td></tr>
            {activityFields(log).map(([label, value]) => <tr key={label}><td>{label}</td><td>{value}</td></tr>)}
            {log.ip_address && <tr><td>Alamat IP</td><td className="mono">{log.ip_address}</td></tr>}
          </tbody>
        </table>
      </div>
    </Modal>
  )
}
