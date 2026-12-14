import type {
  AdminApiErrorPayload,
  AdminReauthResponse,
  AdminSessionUser,
  CatalogResourceId,
  ComposeServiceRequest,
  ComposeServiceResult,
  CustomFieldDefinition,
  DataChecksReport,
  DeleteImpactResponse,
  DuplicateCheckCandidate,
  DuplicateCheckMatch,
  OverviewResponse,
  PagedAuditResponse,
  PagedResourceResponse,
  ResourceMetadata,
  ResourceRecordResponse,
  RouteStopInput,
  SchemaDraft,
} from '../types/admin'

export class AdminApiError extends Error {
  status: number
  payload?: AdminApiErrorPayload

  constructor(status: number, message: string, payload?: AdminApiErrorPayload) {
    super(message)
    this.name = 'AdminApiError'
    this.status = status
    this.payload = payload
  }
}

const API_BASE = '/api/v1/admin'

let csrfHeaderName = 'X-XSRF-TOKEN'
let csrfTokenValue = ''
let unauthorizedListener: (() => void) | null = null

export function registerUnauthorizedHandler(cb: (() => void) | null): void {
  unauthorizedListener = cb
}

function readCookie(name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`))
  return m ? decodeURIComponent(m[1]) : ''
}

export async function ensureCsrfToken(forceRefresh = false): Promise<{ headerName: string; token: string }> {
  if (!forceRefresh) {
    const fromCookie = readCookie('XSRF-TOKEN')
    if (fromCookie) {
      csrfTokenValue = fromCookie
      return { headerName: csrfHeaderName, token: fromCookie }
    }
    if (csrfTokenValue) {
      return { headerName: csrfHeaderName, token: csrfTokenValue }
    }
  }
  const res = await fetch(`${API_BASE}/auth/csrf`, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) {
    throw new AdminApiError(res.status, 'Failed to establish security token.')
  }
  const data = (await res.json()) as { headerName: string; token: string }
  csrfHeaderName = data.headerName || 'X-XSRF-TOKEN'
  csrfTokenValue = data.token || readCookie('XSRF-TOKEN')
  return { headerName: csrfHeaderName, token: csrfTokenValue }
}

export async function adminRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
    body?: unknown
    headers?: Record<string, string>
    skipUnauthorizedNotify?: boolean
    signal?: AbortSignal
  } = {},
): Promise<T> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers ?? {}),
  }

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  if (method !== 'GET') {
    const csrf = await ensureCsrfToken()
    headers[csrf.headerName] = csrf.token
  }

  const doFetch = () =>
    fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers,
      signal: options.signal,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    })

  let res = await doFetch()

  // Retry once cleanly if CSRF cookie rotated after login/logout
  if (res.status === 403 && method !== 'GET') {
    const copyRes = res.clone()
    try {
      const txt = await copyRes.text()
      if (txt.toLowerCase().includes('csrf')) {
        const fresh = await ensureCsrfToken(true)
        headers[fresh.headerName] = fresh.token
        res = await doFetch()
      }
    } catch {
      // fall through to normal error handling
    }
  }

  if (!res.ok) {
    let payload: AdminApiErrorPayload | undefined
    try {
      payload = (await res.json()) as AdminApiErrorPayload
    } catch {
      payload = undefined
    }
    if (res.status === 401 && !options.skipUnauthorizedNotify && unauthorizedListener) {
      unauthorizedListener()
    }
    throw new AdminApiError(
      res.status,
      payload?.message || `Request failed with HTTP ${res.status}`,
      payload,
    )
  }

  if (res.status === 204) {
    return undefined as T
  }
  return (await res.json()) as T
}

const request = adminRequest

export const adminApi = {
  async login(username: string, password: string): Promise<AdminSessionUser> {
    await ensureCsrfToken(true)
    const user = await request<AdminSessionUser>('/auth/login', {
      method: 'POST',
      body: { username, password },
      skipUnauthorizedNotify: true,
    })
    await ensureCsrfToken(true)
    return user
  },

  me(): Promise<AdminSessionUser> {
    return request<AdminSessionUser>('/auth/me', { skipUnauthorizedNotify: true })
  },

  async logout(): Promise<void> {
    await request('/auth/logout', { method: 'POST', skipUnauthorizedNotify: true })
    await ensureCsrfToken(true).catch(() => undefined)
  },

  reauth(password: string, actionScope: string, targetKey: string): Promise<AdminReauthResponse> {
    return request<AdminReauthResponse>('/auth/reauth', {
      method: 'POST',
      body: { password, actionScope, targetKey },
    })
  },

  getOverview(): Promise<OverviewResponse> {
    return request<OverviewResponse>('/overview')
  },

  listMetadata(): Promise<ResourceMetadata[]> {
    return request<ResourceMetadata[]>('/metadata')
  },

  getResourceMetadata(resource: CatalogResourceId): Promise<ResourceMetadata> {
    return request<ResourceMetadata>(`/metadata/${resource}`)
  },

  listResource(
    resource: CatalogResourceId,
    params: Record<string, string | number | boolean | undefined | null> = {},
  ): Promise<PagedResourceResponse> {
    const sp = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        sp.set(k, String(v))
      }
    })
    const qs = sp.toString()
    return request<PagedResourceResponse>(`/${resource}${qs ? `?${qs}` : ''}`)
  },

  getRecord(resource: CatalogResourceId, key: string): Promise<ResourceRecordResponse> {
    return request<ResourceRecordResponse>(`/${resource}/${encodeURIComponent(key)}`)
  },

  createRecord(resource: CatalogResourceId, payload: Record<string, unknown>): Promise<ResourceRecordResponse> {
    return request<ResourceRecordResponse>(`/${resource}`, {
      method: 'POST',
      body: payload,
    })
  },

  updateRecord(
    resource: CatalogResourceId,
    key: string,
    expectedRevision: number,
    payload: Record<string, unknown>,
  ): Promise<ResourceRecordResponse> {
    return request<ResourceRecordResponse>(`/${resource}/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      headers: { 'If-Match': String(expectedRevision) },
      body: { ...payload, expectedRevision },
    })
  },

  deleteImpact(resource: CatalogResourceId, key: string): Promise<DeleteImpactResponse> {
    return request<DeleteImpactResponse>(`/${resource}/${encodeURIComponent(key)}/impact`)
  },

  deleteRecord(
    resource: CatalogResourceId,
    key: string,
    reauthToken: string,
    expectedRevision?: number,
  ): Promise<{ deleted: boolean; key: string; resource: string }> {
    return request(`/${resource}/${encodeURIComponent(key)}`, {
      method: 'DELETE',
      headers: {
        'X-Admin-Reauth': reauthToken,
        ...(expectedRevision !== undefined ? { 'If-Match': String(expectedRevision) } : {}),
      },
    })
  },

  composeCreateService(payload: ComposeServiceRequest): Promise<ComposeServiceResult> {
    return request<ComposeServiceResult>('/services/compose', {
      method: 'POST',
      body: payload,
    })
  },

  composeUpdateService(
    routeId: string,
    expectedServiceRevision: number | null | undefined,
    payload: ComposeServiceRequest,
  ): Promise<ComposeServiceResult> {
    return request<ComposeServiceResult>(`/services/${encodeURIComponent(routeId)}/compose`, {
      method: 'PUT',
      headers:
        expectedServiceRevision != null ? { 'If-Match': String(expectedServiceRevision) } : undefined,
      body: payload,
    })
  },

  async checkBulkBusDuplicates(
    candidates: DuplicateCheckCandidate[],
  ): Promise<DuplicateCheckMatch[]> {
    try {
      return await request<DuplicateCheckMatch[]>('/services/check-duplicates', {
        method: 'POST',
        body: { candidates },
      })
    } catch (err) {
      if (!(err instanceof AdminApiError) || (err.status !== 404 && err.status !== 405 && err.status !== 501)) {
        throw err
      }
      // Fallback against catalog list endpoints if /services/check-duplicates isn't mounted on the active process
      const fetchAll = async (resource: CatalogResourceId) => {
        const first = await adminApi.listResource(resource, { page: 0, size: 100 })
        if (first.totalPages <= 1) return first.items
        const rest = await Promise.all(
          Array.from({ length: Math.min(first.totalPages - 1, 20) }, (_, idx) =>
            adminApi.listResource(resource, { page: idx + 1, size: 100 }),
          ),
        )
        return [...first.items, ...rest.flatMap((r) => r.items)]
      }

      const [services, routes, operators] = await Promise.all([
        fetchAll('bus_services'),
        fetchAll('bus_routes'),
        fetchAll('bus_operators'),
      ])
      const routeById = new Map(routes.map((r) => [String(r.route_id ?? ''), r]))
      const opNameById = new Map(
        operators.map((o) => [String(o.operator_id ?? ''), String(o.operator_name ?? '')]),
      )

      const norm = (v: string) => v.trim().replace(/\s+/g, ' ').toLowerCase()
      const alnum = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '')

      return Promise.all(
        candidates.map(async (c): Promise<DuplicateCheckMatch> => {
          const cName = norm(c.busName)
          const cAlnum = alnum(c.busName)
          const cDir = (c.direction || 'UP').trim().toUpperCase()
          const cCode = norm(c.publicRouteNumber)

          let bestSvc: Record<string, unknown> | null = null
          let bestType: DuplicateCheckMatch['matchType'] = 'NONE'

          for (const svc of services) {
            const rid = String(svc.route_id ?? '')
            const rte = routeById.get(rid)
            const rowName = norm(String(svc.published_bus_name ?? ''))
            const rowAlnum = alnum(String(svc.published_bus_name ?? ''))
            const rowDir = String(rte?.direction ?? 'UP').trim().toUpperCase()
            const rowCode = norm(String(rte?.public_route_number ?? ''))

            const sameName = (cName && rowName === cName) || (cAlnum && rowAlnum === cAlnum)
            if (sameName && rowDir === cDir) {
              bestSvc = svc
              bestType = 'EXACT_NAME_DIRECTION'
              break
            }
            if (sameName && bestType !== 'EXACT_NAME_DIRECTION') {
              bestSvc = svc
              bestType = 'SAME_BUS_NAME'
            } else if (!bestSvc && cCode && rowCode === cCode && rowDir === cDir) {
              bestSvc = svc
              bestType = 'SAME_ROUTE_NUMBER'
            }
          }

          if (!bestSvc) {
            return {
              rowIndex: c.rowIndex,
              matched: false,
              matchType: 'NONE',
              existingRouteId: null,
              existingBusName: null,
              existingPublicRouteNumber: null,
              existingDirection: null,
              existingOperatorId: null,
              existingOperatorName: null,
              existingCoachType: null,
              existingMinFareInr: null,
              existingFirstDeparture: null,
              existingLastDeparture: null,
              existingFrequencyMinMinutes: null,
              existingTypicalDurationMinutes: null,
              existingServiceRevision: null,
              existingRouteRevision: null,
              existingStopNames: [],
            }
          }

          const rid = String(bestSvc.route_id ?? '')
          const rte = routeById.get(rid)
          const [svcDetail, rteDetail] = await Promise.all([
            adminApi.getRecord('bus_services', rid).catch(() => null),
            adminApi.getRecord('bus_routes', rid).catch(() => null),
          ])

          return {
            rowIndex: c.rowIndex,
            matched: true,
            matchType: bestType,
            existingRouteId: rid,
            existingBusName: String(bestSvc.published_bus_name ?? ''),
            existingPublicRouteNumber: rte?.public_route_number ? String(rte.public_route_number) : null,
            existingDirection: rte?.direction ? String(rte.direction) : 'UP',
            existingOperatorId: bestSvc.operator_id ? String(bestSvc.operator_id) : null,
            existingOperatorName:
              opNameById.get(String(bestSvc.operator_id ?? '')) || String(bestSvc.operator_id ?? ''),
            existingCoachType: bestSvc.coach_type ? String(bestSvc.coach_type) : null,
            existingMinFareInr: bestSvc.min_fare_inr != null ? Number(bestSvc.min_fare_inr) : null,
            existingFirstDeparture: bestSvc.first_departure ? String(bestSvc.first_departure).slice(0, 5) : null,
            existingLastDeparture: bestSvc.last_departure ? String(bestSvc.last_departure).slice(0, 5) : null,
            existingFrequencyMinMinutes:
              bestSvc.frequency_min_minutes != null ? Number(bestSvc.frequency_min_minutes) : null,
            existingTypicalDurationMinutes:
              bestSvc.typical_duration_minutes != null ? Number(bestSvc.typical_duration_minutes) : null,
            existingServiceRevision: svcDetail?.revision ?? null,
            existingRouteRevision: rteDetail?.revision ?? null,
            existingStopNames: (svcDetail?.relationships?.stops ?? []).map((st) =>
              String(st.stop_name ?? st.stop_id ?? ''),
            ),
          }
        }),
      )
    }
  },

  replaceRouteStops(
    routeId: string,
    expectedRouteRevision: number,
    stops: RouteStopInput[],
  ): Promise<{ routeId: string; stops: Array<Record<string, unknown>> }> {
    return request(`/routes/${encodeURIComponent(routeId)}/stops`, {
      method: 'PUT',
      headers: { 'If-Match': String(expectedRouteRevision) },
      body: { expectedRouteRevision, stops },
    })
  },

  listCustomFields(resource?: string): Promise<CustomFieldDefinition[]> {
    const qs = resource ? `?resource=${encodeURIComponent(resource)}` : ''
    return request<CustomFieldDefinition[]>(`/field-definitions${qs}`)
  },

  createCustomField(payload: {
    resourceType: string
    fieldKey: string
    label: string
    helpText?: string
    fieldType: string
    options?: string[]
    displayOrder: number
    requiredOnEntry: boolean
  }): Promise<CustomFieldDefinition> {
    return request<CustomFieldDefinition>('/field-definitions', {
      method: 'POST',
      body: payload,
    })
  },

  updateCustomField(
    id: string,
    payload: {
      expectedRevision: number
      label: string
      helpText?: string
      fieldType: string
      options?: string[]
      displayOrder: number
      requiredOnEntry: boolean
      active: boolean
    },
  ): Promise<CustomFieldDefinition> {
    return request<CustomFieldDefinition>(`/field-definitions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    })
  },

  runChecks(): Promise<DataChecksReport> {
    return request<DataChecksReport>('/checks')
  },

  listSchemaDrafts(): Promise<SchemaDraft[]> {
    return request<SchemaDraft[]>('/schema/drafts')
  },

  createSchemaDraft(
    reauthToken: string,
    payload: {
      targetTable: string
      operationType: string
      identifier: string
      dataType?: string
      referenceTable?: string
      referenceColumn?: string
    },
  ): Promise<SchemaDraft> {
    return request<SchemaDraft>('/schema/drafts', {
      method: 'POST',
      headers: { 'X-Admin-Reauth': reauthToken },
      body: payload,
    })
  },

  async downloadSchemaSql(id: string, filename: string): Promise<string> {
    const res = await fetch(`${API_BASE}/schema/drafts/${encodeURIComponent(id)}/export`, {
      method: 'GET',
      credentials: 'include',
    })
    if (!res.ok) {
      throw new AdminApiError(res.status, 'Failed to export Flyway SQL file.')
    }
    const text = await res.text()
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    return text
  },

  verifySchemaDraftInDb(id: string, reauthToken: string): Promise<SchemaDraft> {
    return request<SchemaDraft>(`/schema/drafts/${encodeURIComponent(id)}/verify-db`, {
      method: 'POST',
      headers: { 'X-Admin-Reauth': reauthToken },
    })
  },

  listActivity(params: {
    actor?: string
    resource?: string
    date?: string
    page?: number
    size?: number
  }): Promise<PagedAuditResponse> {
    const sp = new URLSearchParams()
    if (params.actor) sp.set('actor', params.actor)
    if (params.resource) sp.set('resource', params.resource)
    if (params.date) sp.set('date', params.date)
    sp.set('page', String(params.page ?? 0))
    sp.set('size', String(params.size ?? 25))
    return request<PagedAuditResponse>(`/activity?${sp.toString()}`)
  },
}
