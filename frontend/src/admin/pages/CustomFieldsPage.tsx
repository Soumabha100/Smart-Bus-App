import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Power } from 'lucide-react'
import { adminApi } from '../api/adminApi'
import { useAdminAuth } from '../auth/adminAuthHook'
import { AdminShell } from '../components/AdminShell'
import type { CustomFieldDefinition } from '../types/admin'

export function CustomFieldsPage() {
  const { user } = useAdminAuth()
  const queryClient = useQueryClient()
  const isOwner = user?.role === 'OWNER'

  const [resourceType, setResourceType] = useState('bus_services')
  const [fieldKey, setFieldKey] = useState('')
  const [label, setLabel] = useState('')
  const [helpText, setHelpText] = useState('')
  const [fieldType, setFieldType] = useState<CustomFieldDefinition['fieldType']>('TEXT')
  const [optionsRaw, setOptionsRaw] = useState('')
  const [requiredOnEntry, setRequiredOnEntry] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const { data: defs = [], isLoading } = useQuery({
    queryKey: ['admin-custom-fields-all'],
    queryFn: () => adminApi.listCustomFields(),
  })

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isOwner) return
    setSaving(true)
    setErr(null)
    try {
      await adminApi.createCustomField({
        resourceType,
        fieldKey: fieldKey.trim().toLowerCase(),
        label: label.trim(),
        helpText: helpText.trim() || undefined,
        fieldType,
        options:
          fieldType === 'SELECT'
            ? optionsRaw
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
        displayOrder: 0,
        requiredOnEntry,
      })
      setFieldKey('')
      setLabel('')
      setHelpText('')
      setOptionsRaw('')
      await queryClient.invalidateQueries({ queryKey: ['admin-custom-fields-all'] })
      await queryClient.invalidateQueries({ queryKey: ['admin-custom-fields'] })
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to create custom field')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (def: CustomFieldDefinition) => {
    if (!isOwner) return
    await adminApi.updateCustomField(def.id, {
      expectedRevision: def.revision,
      label: def.label,
      helpText: def.helpText ?? undefined,
      fieldType: def.fieldType,
      options: def.options,
      displayOrder: def.displayOrder,
      requiredOnEntry: def.requiredOnEntry,
      active: !def.active,
    })
    await queryClient.invalidateQueries({ queryKey: ['admin-custom-fields-all'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-custom-fields'] })
  }

  return (
    <AdminShell breadcrumb="Custom Fields">
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-extrabold text-[#000D21]">Custom Field Definitions</h1>
          <p className="text-xs text-[#44474E]">
            Extend catalog records dynamically inside <span className="font-mono">admin_ops</span> typed FK value tables without modifying public PostgreSQL schemas or breaking passenger APIs.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className={`${isOwner ? 'lg:col-span-7' : 'lg:col-span-12'} rounded-2xl bg-white border border-[#EAE8E4] overflow-hidden`}>
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#F5F3EF] border-b border-[#E4E2DE] text-[11px] uppercase text-[#44474E]">
                <tr>
                  <th className="py-3 px-4 font-bold">Resource</th>
                  <th className="py-3 px-4 font-bold">Field Key &amp; Label</th>
                  <th className="py-3 px-4 font-bold">Type</th>
                  <th className="py-3 px-4 font-bold text-right">Usage</th>
                  <th className="py-3 px-4 font-bold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE8E4]">
                {isLoading && (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-[#44474E]">Loading field definitions…</td>
                  </tr>
                )}
                {!isLoading && defs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-[#44474E]">No custom fields defined yet.</td>
                  </tr>
                )}
                {defs.map((d) => (
                  <tr key={d.id} className="h-12">
                    <td className="px-4 py-2 font-mono text-[#0B2341]">{d.resourceType}</td>
                    <td className="px-4 py-2">
                      <div className="font-bold text-[#000D21]">{d.label}</div>
                      <div className="font-mono text-[10px] text-[#44474E]">{d.fieldKey}</div>
                    </td>
                    <td className="px-4 py-2 font-mono">{d.fieldType}</td>
                    <td className="px-4 py-2 text-right font-mono">
                      {d.usageCount} filled · {d.missingCount} empty
                    </td>
                    <td className="px-4 py-2 text-right">
                      {isOwner ? (
                        <button
                          type="button"
                          onClick={() => void toggleActive(d)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            d.active
                              ? 'bg-[#E3F6EC] text-[#00522C]'
                              : 'bg-[#F5F3EF] text-[#44474E]'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          {d.active ? 'Active' : 'Archived'}
                        </button>
                      ) : (
                        <span className="text-[11px] font-bold">{d.active ? 'Active' : 'Archived'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {isOwner && (
            <form
              onSubmit={handleCreate}
              className="lg:col-span-5 rounded-2xl bg-white border border-[#EAE8E4] p-5 space-y-3.5 text-xs"
            >
              <h2 className="text-sm font-extrabold text-[#0B2341] flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#A04100]" /> New Custom Field (Owner)
              </h2>

              {err && <div className="rounded-xl bg-[#FFDAD6] p-3 text-[#93000A] font-semibold">{err}</div>}

              <div>
                <label className="block font-bold mb-1">Target Catalog Resource</label>
                <select
                  value={resourceType}
                  onChange={(e) => setResourceType(e.target.value)}
                  className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2"
                >
                  <option value="bus_services">bus_services</option>
                  <option value="bus_routes">bus_routes</option>
                  <option value="bus_operators">bus_operators</option>
                  <option value="bus_stops">bus_stops</option>
                  <option value="bus_cities">bus_cities</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Field Key</label>
                  <input
                    required
                    value={fieldKey}
                    onChange={(e) => setFieldKey(e.target.value.toLowerCase())}
                    placeholder="depot_contact"
                    className="w-full rounded-xl border border-[#C4C6CE] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Field Type</label>
                  <select
                    value={fieldType}
                    onChange={(e) =>
                      setFieldType(e.target.value as CustomFieldDefinition['fieldType'])
                    }
                    className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2"
                  >
                    <option value="TEXT">TEXT</option>
                    <option value="NOTES">NOTES</option>
                    <option value="INTEGER">INTEGER</option>
                    <option value="DECIMAL">DECIMAL</option>
                    <option value="DATE">DATE</option>
                    <option value="BOOLEAN">BOOLEAN</option>
                    <option value="SELECT">SELECT</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Display Label</label>
                <input
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Depot Control Desk"
                  className="w-full rounded-xl border border-[#C4C6CE] px-3 py-2"
                />
              </div>
              {fieldType === 'SELECT' && (
                <div>
                  <label className="block font-bold mb-1">Select Options (comma-separated)</label>
                  <input
                    required
                    value={optionsRaw}
                    onChange={(e) => setOptionsRaw(e.target.value)}
                    placeholder="Daily, Weekdays, Weekend"
                    className="w-full rounded-xl border border-[#C4C6CE] px-3 py-2"
                  />
                </div>
              )}
              <div>
                <label className="block font-bold mb-1">Help Text (optional)</label>
                <input
                  value={helpText}
                  onChange={(e) => setHelpText(e.target.value)}
                  className="w-full rounded-xl border border-[#C4C6CE] px-3 py-2"
                />
              </div>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={requiredOnEntry}
                  onChange={(e) => setRequiredOnEntry(e.target.checked)}
                />
                Required on admin entry
              </label>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-[#0B2341] text-white font-bold hover:bg-[#000D21]"
              >
                {saving ? 'Saving…' : 'Create Field Definition'}
              </button>
            </form>
          )}
        </div>
      </div>
    </AdminShell>
  )
}
