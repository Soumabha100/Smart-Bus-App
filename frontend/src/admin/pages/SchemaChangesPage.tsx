import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Download, FileCode2, Lock } from 'lucide-react'
import { adminApi } from '../api/adminApi'
import { useAdminAuth } from '../auth/adminAuthHook'
import { ReauthPasswordModal } from '../components/AdminDialogs'
import { AdminShell } from '../components/AdminShell'
import type { SchemaDraft } from '../types/admin'

export function SchemaChangesPage() {
  const { user } = useAdminAuth()
  const queryClient = useQueryClient()
  const isOwner = user?.role === 'OWNER'

  const [operationType, setOperationType] =
    useState<SchemaDraft['operationType']>('ADD_NULLABLE_COLUMN')
  const [targetTable, setTargetTable] = useState('bus_services')
  const [identifier, setIdentifier] = useState('')
  const [dataType, setDataType] = useState('VARCHAR(64)')
  const [referenceTable, setReferenceTable] = useState('bus_operators')
  const [referenceColumn, setReferenceColumn] = useState('operator_id')
  const [err, setErr] = useState<string | null>(null)
  const [pendingReauth, setPendingReauth] = useState<
    | { mode: 'create' }
    | { mode: 'verify'; draftId: string }
    | null
  >(null)

  const { data: drafts = [], isLoading } = useQuery({
    queryKey: ['admin-schema-drafts'],
    queryFn: () => adminApi.listSchemaDrafts(),
    enabled: isOwner,
  })

  if (!isOwner) {
    return (
      <AdminShell breadcrumb="Schema Changes">
        <div className="rounded-2xl bg-white border border-[#EAE8E4] p-8 max-w-xl text-sm space-y-2">
          <div className="flex items-center gap-2 font-extrabold text-[#0B2341]">
            <Lock className="w-4 h-4 text-[#A04100]" />
            Owner Authorization Required
          </div>
          <p className="text-[#44474E]">
            Only administrators with the <span className="font-bold">OWNER</span> role may design reviewed Flyway schema drafts or verify migrations against PostgreSQL.
          </p>
        </div>
      </AdminShell>
    )
  }

  const handleVerifiedReauth = async (token: string) => {
    const op = pendingReauth
    setPendingReauth(null)
    if (!op) return
    setErr(null)
    try {
      if (op.mode === 'create') {
        await adminApi.createSchemaDraft(token, {
          targetTable,
          operationType,
          identifier: identifier.trim().toLowerCase(),
          dataType: operationType === 'ADD_NULLABLE_COLUMN' ? dataType : undefined,
          referenceTable: operationType === 'ADD_FOREIGN_KEY' ? referenceTable : undefined,
          referenceColumn: operationType === 'ADD_FOREIGN_KEY' ? referenceColumn : undefined,
        })
        setIdentifier('')
      } else {
        await adminApi.verifySchemaDraftInDb(op.draftId, token)
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-schema-drafts'] })
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Schema draft action failed.')
    }
  }

  return (
    <AdminShell breadcrumb="Schema Changes">
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-extrabold text-[#000D21]">
            Reviewed Flyway Schema Change Designer
          </h1>
          <p className="text-xs text-[#44474E]">
            Generates versioned Flyway SQL drafts for review &amp; migrator-role promotion. Runtime HTTP listeners never run raw DDL automatically.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              setPendingReauth({ mode: 'create' })
            }}
            className="lg:col-span-5 rounded-2xl bg-white border border-[#EAE8E4] p-5 space-y-3.5 text-xs"
          >
            <h2 className="text-sm font-extrabold text-[#0B2341] flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-[#A04100]" /> Propose Migration Draft
            </h2>

            {err && <div className="rounded-xl bg-[#FFDAD6] p-3 text-[#93000A] font-semibold">{err}</div>}

            <div>
              <label className="block font-bold mb-1">Operation</label>
              <select
                value={operationType}
                onChange={(e) =>
                  setOperationType(e.target.value as SchemaDraft['operationType'])
                }
                className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2"
              >
                <option value="ADD_NULLABLE_COLUMN">Add Nullable Column</option>
                <option value="ADD_FOREIGN_KEY">Add Foreign Key</option>
                <option value="NEW_CATALOG_TABLE">New Catalog Extension Table</option>
                <option value="STAGED_RENAME_PLAN">Staged Multi-Release Rename Plan</option>
              </select>
            </div>

            <div>
              <label className="block font-bold mb-1">
                {operationType === 'NEW_CATALOG_TABLE' ? 'New Table Name' : 'Target Public Catalog Table'}
              </label>
              {operationType === 'NEW_CATALOG_TABLE' ? (
                <input
                  required
                  value={targetTable}
                  onChange={(e) => setTargetTable(e.target.value.toLowerCase())}
                  placeholder="bus_route_aliases"
                  className="w-full rounded-xl border border-[#C4C6CE] px-3 py-2 font-mono"
                />
              ) : (
                <select
                  value={targetTable}
                  onChange={(e) => setTargetTable(e.target.value)}
                  className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 font-mono"
                >
                  <option value="bus_services">bus_services</option>
                  <option value="bus_routes">bus_routes</option>
                  <option value="bus_operators">bus_operators</option>
                  <option value="bus_stops">bus_stops</option>
                  <option value="bus_cities">bus_cities</option>
                  <option value="bus_stop_cities">bus_stop_cities</option>
                  <option value="bus_route_stops">bus_route_stops</option>
                </select>
              )}
            </div>

            <div>
              <label className="block font-bold mb-1">
                {operationType === 'ADD_FOREIGN_KEY'
                  ? 'Constraint Name'
                  : operationType === 'NEW_CATALOG_TABLE'
                    ? 'Primary Key Column'
                    : 'Column Identifier'}
              </label>
              <input
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value.toLowerCase())}
                placeholder="e.g. wheelchair_accessible"
                className="w-full rounded-xl border border-[#C4C6CE] px-3 py-2 font-mono"
              />
            </div>

            {operationType === 'ADD_NULLABLE_COLUMN' && (
              <div>
                <label className="block font-bold mb-1">Allowlisted Column Type</label>
                <select
                  value={dataType}
                  onChange={(e) => setDataType(e.target.value)}
                  className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 font-mono"
                >
                  <option value="VARCHAR(64)">VARCHAR(64)</option>
                  <option value="VARCHAR(160)">VARCHAR(160)</option>
                  <option value="TEXT">TEXT</option>
                  <option value="INTEGER">INTEGER</option>
                  <option value="NUMERIC(10,2)">NUMERIC(10,2)</option>
                  <option value="BOOLEAN">BOOLEAN</option>
                  <option value="DATE">DATE</option>
                  <option value="TIMESTAMPTZ">TIMESTAMPTZ</option>
                </select>
              </div>
            )}

            {operationType === 'ADD_FOREIGN_KEY' && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={referenceTable}
                  onChange={(e) => setReferenceTable(e.target.value)}
                  placeholder="Ref Table"
                  className="rounded-xl border border-[#C4C6CE] px-3 py-2 font-mono"
                />
                <input
                  value={referenceColumn}
                  onChange={(e) => setReferenceColumn(e.target.value)}
                  placeholder="Ref Column"
                  className="rounded-xl border border-[#C4C6CE] px-3 py-2 font-mono"
                />
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#0B2341] text-white font-bold hover:bg-[#000D21]"
            >
              Generate Flyway SQL Draft
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {isLoading && <div className="p-6 text-sm text-[#44474E]">Loading schema drafts…</div>}
            {!isLoading && drafts.length === 0 && (
              <div className="rounded-2xl bg-white border border-[#EAE8E4] p-8 text-center text-xs text-[#44474E]">
                No reviewed schema drafts created yet.
              </div>
            )}
            {drafts.map((d) => (
              <div key={d.id} className="rounded-2xl bg-white border border-[#EAE8E4] p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-extrabold text-[#0B2341]">{d.migrationFilename}</div>
                    <div className="text-[#44474E] mt-0.5">
                      {d.operationType} on <span className="font-mono">{d.targetTable}</span> · by {d.createdBy}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${
                      d.status === 'VERIFIED_IN_DB'
                        ? 'bg-[#E3F6EC] text-[#00522C]'
                        : d.status === 'EXPORTED'
                          ? 'bg-[#EFF3F7] text-[#0B2341]'
                          : 'bg-[#FFDBCB] text-[#341000]'
                    }`}
                  >
                    {d.status}
                  </span>
                </div>

                <pre className="rounded-xl bg-[#F5F3EF] border border-[#E4E2DE] p-3 font-mono text-[11px] overflow-x-auto text-[#000D21]">
                  {d.sqlPreview}
                </pre>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void adminApi.downloadSchemaSql(d.id, d.migrationFilename).then(() => queryClient.invalidateQueries({ queryKey: ['admin-schema-drafts'] }))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#C4C6CE] font-bold text-[#0B2341] hover:bg-[#F5F3EF]"
                  >
                    <Download className="w-3.5 h-3.5" /> Download .sql
                  </button>
                  {d.status !== 'VERIFIED_IN_DB' && (
                    <button
                      type="button"
                      onClick={() => setPendingReauth({ mode: 'verify', draftId: d.id })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#00522C] text-white font-bold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verify Applied in PostgreSQL
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <ReauthPasswordModal
        open={Boolean(pendingReauth)}
        title="Verify Owner Password"
        description={
          pendingReauth?.mode === 'create'
            ? 'Confirm your Owner password to create a Flyway schema change draft.'
            : 'Confirm your Owner password to inspect information_schema and verify this migration.'
        }
        actionScope="SCHEMA_DRAFT"
        targetKey={pendingReauth?.mode === 'verify' ? pendingReauth.draftId : 'create'}
        onVerified={(token) => void handleVerifiedReauth(token)}
        onClose={() => setPendingReauth(null)}
      />
    </AdminShell>
  )
}
