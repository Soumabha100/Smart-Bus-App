import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Database,
  Edit3,
  GitFork,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react'
import { adminApi, AdminApiError } from '../api/adminApi'
import { useAdminAuth } from '../auth/adminAuthHook'
import { ConflictResolveModal, ReauthDeleteModal } from '../components/AdminDialogs'
import { AdminShell } from '../components/AdminShell'
import type { CatalogResourceId } from '../types/admin'

type ExplorerTab = 'rows' | 'columns' | 'relationships'

function resolveRowKey(resource: CatalogResourceId, row: Record<string, unknown>): string {
  switch (resource) {
    case 'bus_operators':
      return String(row.operator_id ?? '')
    case 'bus_stops':
      return String(row.stop_id ?? '')
    case 'bus_cities':
      return String(row.city_id ?? '')
    case 'bus_routes':
    case 'bus_services':
      return String(row.route_id ?? '')
    case 'bus_route_stops':
      return String(row.id ?? '')
    case 'bus_stop_cities':
      return btoa(`${String(row.stop_id ?? '')}\0${String(row.city_id ?? '')}`)
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')
  }
}

function encodeFkFilterParam(foreignColumn: string, rawVal: unknown): string {
  const val = String(rawVal ?? '')
  if (foreignColumn === 'operator_id') return `operatorId=${encodeURIComponent(val)}`
  if (foreignColumn === 'route_id') return `routeId=${encodeURIComponent(val)}`
  if (foreignColumn === 'stop_id') return `stopId=${encodeURIComponent(val)}`
  if (foreignColumn === 'city_id') return `cityId=${encodeURIComponent(val)}`
  return `q=${encodeURIComponent(val)}`
}

export function TableExplorerPage() {
  const { user } = useAdminAuth()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { resource: paramResource } = useParams()
  const activeResource = (paramResource as CatalogResourceId) || 'bus_services'

  const [searchParams, setSearchParams] = useSearchParams()
  const [tableFilter, setTableFilter] = useState('')
  const [tab, setTab] = useState<ExplorerTab>('rows')
  const [drawerMode, setDrawerMode] = useState<'edit' | 'create' | null>(null)
  const [drawerKey, setDrawerKey] = useState<string | null>(null)
  const [drawerJson, setDrawerJson] = useState('{}')
  const [drawerRevision, setDrawerRevision] = useState(0)
  const [drawerErr, setDrawerErr] = useState<string | null>(null)
  const [deleteKey, setDeleteKey] = useState<string | null>(null)
  const [conflict, setConflict] = useState<{ open: boolean; message: string; rev?: number; state?: Record<string, unknown> }>({
    open: false,
    message: '',
  })
  const [priorReturnUrl, setPriorReturnUrl] = useState<string | null>(null)

  const q = searchParams.get('q') ?? ''
  const routeIdFilter = searchParams.get('routeId') ?? ''
  const stopIdFilter = searchParams.get('stopId') ?? ''
  const cityIdFilter = searchParams.get('cityId') ?? ''
  const operatorIdFilter = searchParams.get('operatorId') ?? ''
  const page = Math.max(0, Number(searchParams.get('page') ?? '0') || 0)

  const { data: metadataList = [] } = useQuery({
    queryKey: ['admin-all-metadata'],
    queryFn: () => adminApi.listMetadata(),
  })

  const filteredTables = useMemo(
    () =>
      metadataList.filter(
        (m) =>
          m.tableName.toLowerCase().includes(tableFilter.toLowerCase()) ||
          m.displayName.toLowerCase().includes(tableFilter.toLowerCase()),
      ),
    [metadataList, tableFilter],
  )

  const currentMeta = useMemo(
    () => metadataList.find((m) => m.resource === activeResource),
    [metadataList, activeResource],
  )

  const { data: rowsData, isLoading: rowsLoading, refetch: refetchRows } = useQuery({
    queryKey: [
      'admin-table-rows',
      activeResource,
      q,
      routeIdFilter,
      stopIdFilter,
      cityIdFilter,
      operatorIdFilter,
      page,
    ],
    queryFn: () =>
      adminApi.listResource(activeResource, {
        q,
        routeId: routeIdFilter,
        stopId: stopIdFilter,
        cityId: cityIdFilter,
        operatorId: operatorIdFilter,
        page,
        size: 25,
      }),
    enabled: tab === 'rows',
  })

  const fkColumnsByName = useMemo(() => {
    const map = new Map<string, { foreignTable: string; foreignColumn: string }>()
    currentMeta?.columns.forEach((col) => {
      if (col.foreignTable && col.foreignColumn) {
        map.set(col.columnName, {
          foreignTable: col.foreignTable,
          foreignColumn: col.foreignColumn,
        })
      }
    })
    return map
  }, [currentMeta])

  const openEditRow = async (row: Record<string, unknown>) => {
    const key = resolveRowKey(activeResource, row)
    setDrawerErr(null)
    setDrawerMode('edit')
    setDrawerKey(key)
    try {
      const detail = await adminApi.getRecord(activeResource, key)
      setDrawerRevision(detail.revision)
      setDrawerJson(JSON.stringify(detail.data, null, 2))
    } catch (err) {
      setDrawerErr(err instanceof Error ? err.message : 'Unable to load record')
    }
  }

  const openCreateRow = () => {
    setDrawerErr(null)
    setDrawerMode('create')
    setDrawerKey(null)
    const template: Record<string, unknown> = {}
    currentMeta?.columns.forEach((col) => {
      if (col.editable) {
        template[col.columnName] = col.defaultValue ?? ''
      }
    })
    setDrawerJson(JSON.stringify(template, null, 2))
  }

  const snakeToCamelPayload = (rawObj: Record<string, unknown>) => {
    const camel: Record<string, unknown> = {}
    Object.entries(rawObj).forEach(([k, v]) => {
      const cc = k.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase())
      camel[k] = v
      camel[cc] = v
    })
    return camel
  }

  const handleDrawerSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setDrawerErr(null)
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(drawerJson) as Record<string, unknown>
    } catch {
      setDrawerErr('Invalid JSON syntax in payload editor.')
      return
    }
    const normalized = snakeToCamelPayload(parsed)
    try {
      if (drawerMode === 'create') {
        await adminApi.createRecord(activeResource, normalized)
      } else if (drawerMode === 'edit' && drawerKey) {
        await adminApi.updateRecord(activeResource, drawerKey, drawerRevision, normalized)
      }
      setDrawerMode(null)
      await refetchRows()
      await queryClient.invalidateQueries({ queryKey: ['admin-all-metadata'] })
      await queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 409) {
        setConflict({
          open: true,
          message: error.message,
          rev: error.payload?.currentRevision,
          state: error.payload?.currentState,
        })
      } else {
        setDrawerErr(error instanceof Error ? error.message : 'Failed to save row')
      }
    }
  }

  const followFk = (foreignTable: string, foreignColumn: string, val: unknown) => {
    const returnHere = `/admin/tables/${activeResource}${window.location.search}`
    setPriorReturnUrl(returnHere)
    const qs = encodeFkFilterParam(foreignColumn, val)
    navigate(`/admin/tables/${foreignTable}?${qs}`)
  }

  const updateSearch = (nextQ: string, nextPage = 0) => {
    const sp = new URLSearchParams(searchParams)
    if (nextQ.trim()) sp.set('q', nextQ)
    else sp.delete('q')
    if (nextPage > 0) sp.set('page', String(nextPage))
    else sp.delete('page')
    setSearchParams(sp)
  }

  const displayColumns = useMemo(() => {
    if (rowsData?.items && rowsData.items.length > 0) {
      return Object.keys(rowsData.items[0])
    }
    return currentMeta?.columns.map((c) => c.columnName) ?? []
  }, [rowsData, currentMeta])

  return (
    <AdminShell
      breadcrumb={`Table Explorer / ${activeResource}`}
      primaryAction={
        <button
          type="button"
          onClick={openCreateRow}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#A04100] text-white text-xs font-bold"
        >
          <Plus className="w-3.5 h-3.5" /> Add Row
        </button>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Table Tree (Neon-inspired) */}
        <div className="lg:col-span-3 rounded-2xl bg-white border border-[#EAE8E4] p-3.5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#0B2341]">
            <Database className="w-4 h-4 text-[#A04100]" />
            <span>Catalog Tables (public)</span>
          </div>
          <input
            type="search"
            value={tableFilter}
            onChange={(e) => setTableFilter(e.target.value)}
            placeholder="Filter tables…"
            className="w-full rounded-xl border border-[#C4C6CE] px-3 py-1.5 text-xs"
          />
          <div className="space-y-1">
            {filteredTables.map((m) => {
              const active = m.resource === activeResource
              return (
                <button
                  key={m.resource}
                  type="button"
                  onClick={() => navigate(`/admin/tables/${m.resource}`)}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition-colors ${
                    active
                      ? 'bg-[#0B2341] text-white border-[#0B2341]'
                      : 'bg-white text-[#000D21] border-transparent hover:bg-[#F5F3EF]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="truncate">{m.displayName}</span>
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                        active ? 'bg-white/15 text-white' : 'bg-[#F5F3EF] text-[#44474E]'
                      }`}
                    >
                      {m.rowCount}
                    </span>
                  </div>
                  <div
                    className={`font-mono text-[10px] mt-0.5 ${
                      active ? 'text-white/75' : 'text-[#44474E]'
                    }`}
                  >
                    public.{m.tableName}
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Right Workspace */}
        <div className="lg:col-span-9 space-y-4">
          <div className="rounded-2xl bg-white border border-[#EAE8E4] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold text-[#000D21]">
                  {currentMeta?.displayName ?? activeResource}
                </h1>
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#F5F3EF] text-[#0B2341]">
                  public.{currentMeta?.tableName ?? activeResource}
                </span>
              </div>
              {priorReturnUrl && (
                <button
                  type="button"
                  onClick={() => {
                    const dest = priorReturnUrl
                    setPriorReturnUrl(null)
                    navigate(dest)
                  }}
                  className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-[#A04100] hover:underline"
                >
                  <ArrowLeft className="w-3 h-3" /> Return to prior filter/page
                </button>
              )}
            </div>

            <div className="inline-flex rounded-xl bg-[#F5F3EF] p-1 border border-[#E4E2DE]">
              <button
                type="button"
                onClick={() => setTab('rows')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
                  tab === 'rows' ? 'bg-white text-[#0B2341] shadow-xs' : 'text-[#44474E]'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" /> Rows
              </button>
              <button
                type="button"
                onClick={() => setTab('columns')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
                  tab === 'columns' ? 'bg-white text-[#0B2341] shadow-xs' : 'text-[#44474E]'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" /> Columns ({currentMeta?.columns.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setTab('relationships')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
                  tab === 'relationships' ? 'bg-white text-[#0B2341] shadow-xs' : 'text-[#44474E]'
                }`}
              >
                <GitFork className="w-3.5 h-3.5" /> Relationships ({currentMeta?.relationships.length ?? 0})
              </button>
            </div>
          </div>

          {tab === 'rows' && (
            <div className="rounded-2xl bg-white border border-[#EAE8E4] overflow-hidden">
              <div className="p-3.5 border-b border-[#EAE8E4] flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="w-4 h-4 text-[#44474E] absolute left-3 top-2" />
                  <input
                    type="search"
                    value={q}
                    onChange={(e) => updateSearch(e.target.value, 0)}
                    placeholder={`Search rows in ${activeResource}…`}
                    className="w-full rounded-xl border border-[#C4C6CE] pl-9 pr-3 py-1.5 text-xs"
                  />
                </div>
                {(routeIdFilter || stopIdFilter || cityIdFilter || operatorIdFilter) && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-full bg-[#EFF3F7] font-mono text-[#0B2341]">
                      FK Filter:{' '}
                      {[routeIdFilter, stopIdFilter, cityIdFilter, operatorIdFilter]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/admin/tables/${activeResource}`)}
                      className="text-[#A04100] font-bold hover:underline"
                    >
                      Clear filter
                    </button>
                  </div>
                )}
              </div>

              <div className="admin-table-scroll overflow-x-auto max-h-[60vh]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#F5F3EF] border-b border-[#E4E2DE] text-[11px] font-bold text-[#44474E]">
                    <tr>
                      {displayColumns.map((col) => (
                        <th key={col} className="py-2.5 px-3 font-mono whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE8E4]">
                    {rowsLoading && (
                      <tr>
                        <td colSpan={displayColumns.length + 1} className="p-6 text-center text-[#44474E]">
                          Loading rows…
                        </td>
                      </tr>
                    )}
                    {!rowsLoading &&
                      rowsData?.items.map((row, idx) => {
                        const key = resolveRowKey(activeResource, row)
                        return (
                          <tr key={`${key}-${idx}`} className="h-11 hover:bg-[#FBF9F5]">
                            {displayColumns.map((col) => {
                              const raw = row[col]
                              const fk = fkColumnsByName.get(col)
                              return (
                                <td key={col} className="px-3 py-2 whitespace-nowrap max-w-[220px] truncate">
                                  {raw === null || raw === undefined ? (
                                    <span className="text-[#44474E]/60 italic font-mono">NULL</span>
                                  ) : fk ? (
                                    <button
                                      type="button"
                                      onClick={() => followFk(fk.foreignTable, fk.foreignColumn, raw)}
                                      className="font-mono font-bold text-[#0B2341] underline decoration-[#FC7728] underline-offset-2 hover:text-[#A04100]"
                                      title={`Follow FK -> ${fk.foreignTable}.${fk.foreignColumn}`}
                                    >
                                      {String(raw)}
                                    </button>
                                  ) : (
                                    <span className="font-mono text-[#000D21]">{String(raw)}</span>
                                  )}
                                </td>
                              )
                            })}
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => void openEditRow(row)}
                                className="p-1.5 rounded-lg text-[#44474E] hover:bg-[#EAE8E4] hover:text-[#0B2341]"
                                title="Edit row"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {user?.role === 'OWNER' && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteKey(key)}
                                  className="p-1.5 rounded-lg text-[#44474E] hover:bg-[#FFDAD6] hover:text-[#BA1A1A]"
                                  title="Delete row (Owner)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                  </tbody>
                </table>
              </div>

              {rowsData && (
                <div className="px-4 py-3 border-t border-[#EAE8E4] bg-[#FBF9F5] flex items-center justify-between text-xs text-[#44474E]">
                  <span>
                    Page {rowsData.page + 1} of {Math.max(1, rowsData.totalPages)} ({rowsData.totalElements}{' '}
                    rows)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={rowsData.page <= 0}
                      onClick={() => updateSearch(q, rowsData.page - 1)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#C4C6CE] bg-white font-semibold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={rowsData.page + 1 >= rowsData.totalPages}
                      onClick={() => updateSearch(q, rowsData.page + 1)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#C4C6CE] bg-white font-semibold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      Next <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'columns' && currentMeta && (
            <div className="rounded-2xl bg-white border border-[#EAE8E4] overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#F5F3EF] border-b border-[#E4E2DE] text-[11px] uppercase text-[#44474E]">
                  <tr>
                    <th className="py-2.5 px-4 font-bold">Column Name</th>
                    <th className="py-2.5 px-4 font-bold">PostgreSQL Type</th>
                    <th className="py-2.5 px-4 font-bold">Nullable</th>
                    <th className="py-2.5 px-4 font-bold">Key / Foreign Ref</th>
                    <th className="py-2.5 px-4 font-bold">Editable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE8E4]">
                  {currentMeta.columns.map((col) => (
                    <tr key={col.columnName} className="h-10">
                      <td className="px-4 py-2 font-mono font-bold text-[#000D21]">{col.columnName}</td>
                      <td className="px-4 py-2 font-mono text-[#44474E]">{col.dataType}</td>
                      <td className="px-4 py-2">{col.nullable ? 'NULL' : 'NOT NULL'}</td>
                      <td className="px-4 py-2 font-mono">
                        {col.primaryKey && (
                          <span className="px-1.5 py-0.5 rounded bg-[#0B2341] text-white text-[10px] mr-1">
                            PK
                          </span>
                        )}
                        {col.foreignTable && (
                          <button
                            type="button"
                            onClick={() => navigate(`/admin/tables/${col.foreignTable}`)}
                            className="text-[#A04100] font-bold hover:underline"
                          >
                            FK → {col.foreignTable}.{col.foreignColumn}
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-2">{col.editable ? 'Writable' : 'Read-only'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'relationships' && currentMeta && (
            <div className="rounded-2xl bg-white border border-[#EAE8E4] p-5 space-y-4">
              <h2 className="text-sm font-extrabold text-[#0B2341]">
                Bidirectional Foreign-Key Graph for <span className="font-mono">{currentMeta.tableName}</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {currentMeta.relationships.map((rel) => {
                  const targetTable =
                    rel.direction === 'OUTBOUND' ? rel.toTable : rel.fromTable
                  return (
                    <div
                      key={`${rel.constraintName}-${rel.fromColumn}`}
                      className="rounded-xl border border-[#EAE8E4] bg-[#FBF9F5] p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                            rel.direction === 'OUTBOUND'
                              ? 'bg-[#EFF3F7] text-[#0B2341]'
                              : 'bg-[#FFDBCB] text-[#341000]'
                          }`}
                        >
                          {rel.direction}
                        </span>
                        <div className="font-mono font-bold text-[#000D21]">
                          {rel.fromTable}.{rel.fromColumn} → {rel.toTable}.{rel.toColumn}
                        </div>
                        <div className="text-[#44474E]">
                          Constraint <span className="font-mono">{rel.constraintName}</span> · ON DELETE{' '}
                          <span className="font-bold">{rel.onDeleteAction}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/admin/tables/${targetTable}`)}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#C4C6CE] font-bold text-[#0B2341] hover:bg-[#EFF3F7]"
                      >
                        Open <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Edit / Create Drawer */}
      {drawerMode && (
        <div className="fixed inset-0 z-40 flex justify-end bg-[#0B2341]/40">
          <div className="w-full max-w-lg bg-white h-full border-l border-[#EAE8E4] shadow-xl flex flex-col">
            <div className="px-5 py-4 border-b border-[#EAE8E4] flex items-center justify-between bg-[#FBF9F5]">
              <div>
                <div className="text-[11px] font-bold uppercase text-[#A04100]">
                  {drawerMode === 'create' ? 'Insert Validated Row' : `Edit Row · v${drawerRevision}`}
                </div>
                <div className="text-sm font-mono font-extrabold text-[#000D21]">
                  {activeResource} {drawerKey ? `/ ${drawerKey}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerMode(null)}
                className="p-1.5 rounded-lg text-[#44474E] hover:bg-[#EAE8E4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleDrawerSave} className="flex-1 flex flex-col p-5 gap-3">
              {drawerErr && (
                <div className="rounded-xl bg-[#FFDAD6] p-3 text-xs font-semibold text-[#93000A]">
                  {drawerErr}
                </div>
              )}
              <textarea
                value={drawerJson}
                onChange={(e) => setDrawerJson(e.target.value)}
                rows={18}
                className="flex-1 w-full rounded-xl border border-[#C4C6CE] p-3 font-mono text-xs focus:border-[#0B2341] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerMode(null)}
                  className="px-4 py-2 rounded-xl border border-[#C4C6CE] text-xs font-bold text-[#44474E]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0B2341] text-white text-xs font-bold"
                >
                  Save via Validated API
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ReauthDeleteModal
        open={Boolean(deleteKey)}
        resource={activeResource}
        targetKey={deleteKey ?? ''}
        onClose={() => setDeleteKey(null)}
        onDeleted={() => {
          setDeleteKey(null)
          void refetchRows()
          void queryClient.invalidateQueries({ queryKey: ['admin-all-metadata'] })
        }}
      />

      <ConflictResolveModal
        open={conflict.open}
        message={conflict.message}
        currentRevision={conflict.rev}
        currentState={conflict.state}
        onClose={() => setConflict({ open: false, message: '' })}
        onReloadServer={() => {
          setConflict({ open: false, message: '' })
          if (conflict.state) {
            setDrawerJson(JSON.stringify(conflict.state, null, 2))
            if (conflict.rev !== undefined) setDrawerRevision(conflict.rev)
          }
        }}
      />
    </AdminShell>
  )
}
