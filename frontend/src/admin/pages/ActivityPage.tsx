import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { adminApi } from '../api/adminApi'
import { AdminShell } from '../components/AdminShell'

export function ActivityPage() {
  const [actor, setActor] = useState('')
  const [resource, setResource] = useState('')
  const [page, setPage] = useState(0)

  const { data, isLoading } = useQuery({
    queryKey: ['admin-activity', actor, resource, page],
    queryFn: () =>
      adminApi.listActivity({
        actor: actor || undefined,
        resource: resource || undefined,
        page,
        size: 25,
      }),
  })

  return (
    <AdminShell breadcrumb="Activity Audit Log">
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[#000D21]">Admin Audit Trail</h1>
            <p className="text-xs text-[#44474E]">
              Append-only log in <span className="font-mono">admin_ops.admin_audit_events</span> tracking every authentication event and catalog mutation.
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="search"
              value={actor}
              onChange={(e) => {
                setActor(e.target.value)
                setPage(0)
              }}
              placeholder="Filter actor…"
              className="rounded-xl border border-[#C4C6CE] bg-white px-3 py-1.5 text-xs"
            />
            <input
              type="search"
              value={resource}
              onChange={(e) => {
                setResource(e.target.value)
                setPage(0)
              }}
              placeholder="Filter resource…"
              className="rounded-xl border border-[#C4C6CE] bg-white px-3 py-1.5 text-xs"
            />
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#EAE8E4] overflow-hidden">
          <div className="admin-table-scroll overflow-x-auto max-h-[68vh]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#F5F3EF] border-b border-[#E4E2DE] text-[11px] uppercase text-[#44474E]">
                <tr>
                  <th className="py-3 px-4 font-bold">Time (UTC)</th>
                  <th className="py-3 px-4 font-bold">Actor</th>
                  <th className="py-3 px-4 font-bold">Action</th>
                  <th className="py-3 px-4 font-bold">Resource</th>
                  <th className="py-3 px-4 font-bold">Outcome</th>
                  <th className="py-3 px-4 font-bold">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE8E4]">
                {isLoading && (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-[#44474E]">Loading audit events…</td>
                  </tr>
                )}
                {data?.items.map((ev) => (
                  <tr key={ev.id} className="h-11">
                    <td className="px-4 py-2 font-mono text-[11px] text-[#44474E] whitespace-nowrap">
                      {ev.createdAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="px-4 py-2 font-bold text-[#0B2341]">{ev.actorUsername}</td>
                    <td className="px-4 py-2 font-mono">{ev.action}</td>
                    <td className="px-4 py-2 font-mono">
                      {ev.resourceType}:{ev.resourceKey}
                    </td>
                    <td className="px-4 py-2">
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          ev.outcome === 'SUCCESS'
                            ? 'bg-[#E3F6EC] text-[#00522C]'
                            : 'bg-[#FFDAD6] text-[#93000A]'
                        }`}
                      >
                        {ev.outcome}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-[#44474E] max-w-xs truncate">
                      {ev.changeReason || ev.installationId}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data && (
            <div className="px-4 py-3 border-t border-[#EAE8E4] bg-[#FBF9F5] flex items-center justify-between text-xs text-[#44474E]">
              <span>
                Page {data.page + 1} of {Math.max(1, data.totalPages)} ({data.totalElements} events)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={data.page <= 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="px-2.5 py-1.5 rounded-lg border border-[#C4C6CE] bg-white font-semibold disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={data.page + 1 >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#C4C6CE] bg-white font-semibold disabled:opacity-40 inline-flex items-center gap-1"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  )
}
