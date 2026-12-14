import { useQuery } from '@tanstack/react-query'
import { adminApi } from '../api/adminApi'
import type { CatalogResourceId, CustomFieldDefinition } from '../types/admin'

export function CustomFieldsSection({
  resourceType,
  values,
  onChange,
  fieldErrors,
}: {
  resourceType: Extract<
    CatalogResourceId,
    'bus_operators' | 'bus_stops' | 'bus_cities' | 'bus_routes' | 'bus_services'
  >
  values: Record<string, unknown>
  onChange: (nextValues: Record<string, unknown>) => void
  fieldErrors?: Record<string, string>
}) {
  const { data: definitions = [] } = useQuery({
    queryKey: ['admin-custom-fields', resourceType],
    queryFn: () => adminApi.listCustomFields(resourceType),
  })

  const activeDefs = definitions.filter((d) => d.active)
  if (activeDefs.length === 0) {
    return null
  }

  const updateKey = (key: string, val: unknown) => {
    onChange({
      ...values,
      [key]: val,
    })
  }

  return (
    <div className="rounded-2xl border border-[#E4E2DE] bg-[#FBF9F5] p-4 space-y-3">
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#0B2341]">
          Admin Custom Fields
        </h3>
        <p className="text-xs text-[#44474E] mt-0.5">
          Stored in typed <span className="font-mono">admin_ops</span> tables without altering public contracts.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {activeDefs.map((def) => (
          <CustomFieldControl
            key={def.id}
            definition={def}
            value={values[def.fieldKey]}
            error={fieldErrors?.[`custom.${def.fieldKey}`]}
            onChange={(val) => updateKey(def.fieldKey, val)}
          />
        ))}
      </div>
    </div>
  )
}

function CustomFieldControl({
  definition,
  value,
  error,
  onChange,
}: {
  definition: CustomFieldDefinition
  value: unknown
  error?: string
  onChange: (val: unknown) => void
}) {
  const strVal = value === undefined || value === null ? '' : String(value)

  return (
    <div className={definition.fieldType === 'NOTES' ? 'md:col-span-2' : ''}>
      <label className="block text-xs font-semibold text-[#000D21] mb-1">
        {definition.label}
        {definition.requiredOnEntry && <span className="text-[#BA1A1A] ml-0.5">*</span>}
      </label>

      {definition.fieldType === 'NOTES' ? (
        <textarea
          rows={2}
          value={strVal}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 text-sm focus:border-[#0B2341] focus:outline-none"
        />
      ) : definition.fieldType === 'BOOLEAN' ? (
        <label className="inline-flex items-center gap-2 rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked)}
            className="rounded border-[#C4C6CE] text-[#0B2341]"
          />
          <span>{value ? 'Yes' : 'No'}</span>
        </label>
      ) : definition.fieldType === 'SELECT' ? (
        <select
          value={strVal}
          onChange={(e) => onChange(e.target.value || null)}
          className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 text-sm focus:border-[#0B2341] focus:outline-none"
        >
          <option value="">Select…</option>
          {definition.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={
            definition.fieldType === 'INTEGER' || definition.fieldType === 'DECIMAL'
              ? 'number'
              : definition.fieldType === 'DATE'
                ? 'date'
                : 'text'
          }
          step={definition.fieldType === 'DECIMAL' ? '0.01' : undefined}
          value={strVal}
          onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
          className="w-full rounded-xl border border-[#C4C6CE] bg-white px-3 py-2 text-sm focus:border-[#0B2341] focus:outline-none"
        />
      )}

      {definition.helpText && <p className="text-[11px] text-[#44474E] mt-1">{definition.helpText}</p>}
      {error && <p className="text-[11px] font-semibold text-[#BA1A1A] mt-1">{error}</p>}
    </div>
  )
}
