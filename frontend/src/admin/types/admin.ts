export type AdminRole = 'OWNER' | 'EDITOR'

export type CatalogResourceId =
  | 'bus_services'
  | 'bus_operators'
  | 'bus_routes'
  | 'bus_stops'
  | 'bus_cities'
  | 'bus_stop_cities'
  | 'bus_route_stops'

export interface AdminSessionUser {
  userId: string
  username: string
  displayName: string
  role: AdminRole
  installationId: string
  dbTargetLabel: string
  dbTargetMode: string
  sessionExpiresAt: string | null
}

export interface AdminReauthResponse {
  reauthToken: string
  expiresAt: string
}

export interface OverviewCounts {
  operators: number
  stops: number
  cities: number
  stopCityMappings: number
  routes: number
  services: number
  routeStops: number
  directoryOnlyRoutes: number
  routesWithoutStops: number
  unmappedStops: number
}

export interface RecentActivityItem {
  id: number
  actorUsername: string
  resourceType: string
  resourceKey: string
  action: string
  outcome: string
  createdAt: string
}

export interface OverviewResponse {
  dbTargetLabel: string
  dbTargetMode: string
  counts: OverviewCounts
  recentChanges: RecentActivityItem[]
}

export interface ColumnMetadata {
  columnName: string
  dataType: string
  nullable: boolean
  defaultValue: string | null
  primaryKey: boolean
  editable: boolean
  foreignTable: string | null
  foreignColumn: string | null
}

export interface TableRelationship {
  constraintName: string
  fromTable: string
  fromColumn: string
  toTable: string
  toColumn: string
  onDeleteAction: string
  direction: string
}

export interface ResourceMetadata {
  resource: CatalogResourceId
  tableName: string
  displayName: string
  compositeKey: boolean
  rowCount: number
  columns: ColumnMetadata[]
  relationships: TableRelationship[]
}

export interface PagedResourceResponse {
  resource: CatalogResourceId
  items: Array<Record<string, unknown>>
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export interface ResourceRecordResponse {
  resource: CatalogResourceId
  key: string
  revision: number
  data: Record<string, unknown>
  customValues: Record<string, unknown>
  relationships: Record<string, Array<Record<string, unknown>>>
}

export interface DeleteImpactItem {
  table: string
  count: number
  effect: string
  description: string
}

export interface DeleteImpactResponse {
  resource: CatalogResourceId
  key: string
  displayName: string
  eligibleForDelete: boolean
  blockReason: string | null
  revision: number
  impacts: DeleteImpactItem[]
}

export interface RouteStopInput {
  stopSequence: number
  stopId: string
  pickupAllowed: boolean
  dropoffAllowed: boolean
}

export interface InlineOperatorDraft {
  operatorId: string
  operatorName: string
  serviceType: string
}

export interface InlineRouteDraft {
  routeId: string
  publicRouteNumber: string
  direction: string
  serviceCategory: string
  originStopId: string
  destinationStopId: string
  viaSummary: string
  verificationStatus: string
}

export interface InlineStopDraft {
  stopId: string
  stopName: string
  locality: string
  district: string
  state: string
  latitude: number | null
  longitude: number | null
  cityIds: string[]
}

export interface ComposeServiceRequest {
  expectedServiceRevision?: number | null
  expectedRouteRevision?: number | null
  createNewOperator: boolean
  newOperator?: InlineOperatorDraft | null
  existingOperatorId?: string
  createNewRoute: boolean
  copySharedRoute: boolean
  existingRouteId?: string
  routeDraft?: InlineRouteDraft | null
  inlineNewStops: InlineStopDraft[]
  replaceRouteStops: boolean
  routeStops: RouteStopInput[]
  publishedBusName: string
  coachType: string
  isAc: boolean
  seatType: string
  calendarId: string
  firstDeparture: string
  lastDeparture: string
  frequencyMinMinutes: number
  typicalDurationMinutes: number
  minFareInr: number
  sourceId: string
  verificationStatus: string
  customFields?: Record<string, unknown>
}

export interface ComposeServiceResult {
  routeId: string
  operatorId: string
  serviceRevision: number
  routeRevision: number
  stopCount: number
  message: string
}

export interface DuplicateCheckCandidate {
  rowIndex: number
  busName: string
  direction: string
  publicRouteNumber: string
}

export interface DuplicateCheckMatch {
  rowIndex: number
  matched: boolean
  matchType: 'NONE' | 'EXACT_NAME_DIRECTION' | 'SAME_BUS_NAME' | 'SAME_ROUTE_NUMBER' | string
  existingRouteId: string | null
  existingBusName: string | null
  existingPublicRouteNumber: string | null
  existingDirection: string | null
  existingOperatorId: string | null
  existingOperatorName: string | null
  existingCoachType: string | null
  existingMinFareInr: number | null
  existingFirstDeparture: string | null
  existingLastDeparture: string | null
  existingFrequencyMinMinutes: number | null
  existingTypicalDurationMinutes: number | null
  existingServiceRevision: number | null
  existingRouteRevision: number | null
  existingStopNames: string[]
}

export interface CustomFieldDefinition {
  id: string
  resourceType: string
  fieldKey: string
  label: string
  helpText: string | null
  fieldType: 'TEXT' | 'NOTES' | 'INTEGER' | 'DECIMAL' | 'DATE' | 'BOOLEAN' | 'SELECT'
  options: string[]
  displayOrder: number
  requiredOnEntry: boolean
  active: boolean
  revision: number
  usageCount: number
  missingCount: number
}

export interface CheckFindingItem {
  key: string
  label: string
  detail: string
}

export interface IntegritySummary {
  totalChecks: number
  passedChecks: number
  needsReviewChecks: number
  notApplicableChecks: number
}

export interface DataCheckItem {
  id: string
  category: string
  severity: 'OK' | 'INFO' | 'WARN' | 'ERROR'
  status?: 'PASSED' | 'NEEDS_REVIEW' | 'NOT_APPLICABLE' | string
  title: string
  description: string
  targetResource: CatalogResourceId | string
  entityLabel?: string
  suggestedAction: string
  count: number
  samples: CheckFindingItem[]
}

export interface DataChecksReport {
  checkedAt: string
  totalChecks: number
  totalFindings: number
  warningChecks: number
  summary?: IntegritySummary
  checks: DataCheckItem[]
}

export interface FindingRow {
  findingKey: string
  recordId: string
  recordName: string
  entityType: string
  currentValue: string
  detectedIssue: string
  severity: 'OK' | 'INFO' | 'WARN' | 'ERROR' | string
  resolutionStatus: 'Unresolved' | 'Under Review' | 'Verified Exception' | string
  targetResource: string
  metadata: Record<string, unknown>
}

export interface PagedFindingsResponse {
  checkId: string
  checkTitle: string
  targetResource: string
  totalElements: number
  page: number
  size: number
  totalPages: number
  items: FindingRow[]
}

export interface StopSnapshot {
  stopId: string
  stopName: string
  locality: string
  district: string
  state: string
  latitude: number | null
  longitude: number | null
  revision: number
  originRouteCount: number
  destinationRouteCount: number
  routeStopVisitCount: number
  cities: Array<Record<string, unknown>>
  routes: Array<Record<string, unknown>>
}

export interface ExceptionDecision {
  decisionStatus: string
  reason: string
  decidedBy: string
  decidedAt: string | null
  evidenceChanged: boolean
}

export interface FindingDetailResponse {
  checkId: string
  checkTitle: string
  severity: string
  targetResource: string
  findingKey: string
  recordId: string
  recordName: string
  detectedIssue: string
  applicationImpact: string
  recommendedAction: string
  resolutionStatus: string
  revision: number
  canMutate: boolean
  isOwner: boolean
  primaryRecord: Record<string, unknown>
  relationships: Record<string, Array<Record<string, unknown>>>
  duplicateA: StopSnapshot | null
  duplicateB: StopSnapshot | null
  distanceMeters: number | null
  duplicateReason: string | null
  exceptionDecision: ExceptionDecision | null
  extra: Record<string, unknown>
}

export interface ResolutionDecisionRequest {
  decisionStatus: 'VERIFIED_EXCEPTION' | 'DISTINCT_PAIR' | 'UNDER_REVIEW' | 'REOPEN'
  reason: string
}

export interface ResolveFindingRequest {
  actionType: string
  expectedRevision?: number | null
  secondaryRevision?: number | null
  reason?: string
  cityId?: string
  newCityId?: string
  latitude?: number | null
  longitude?: number | null
  originStopId?: string
  destinationStopId?: string
  routeStops?: RouteStopInput[]
  targetStopId?: string
  survivingStopId?: string
  retiredStopId?: string
  stopName?: string
  locality?: string
  district?: string
  state?: string
  operatorId?: string
  publishedBusName?: string
  coachType?: string
  isAc?: boolean
  seatType?: string
  calendarId?: string
  firstDeparture?: string
  lastDeparture?: string
  frequencyMinMinutes?: number
  typicalDurationMinutes?: number
  minFareInr?: number
  sourceId?: string
  verificationStatus?: string
  customFields?: Record<string, unknown>
}

export interface ResolutionOutcomeResponse {
  checkId: string
  findingKey: string
  actionType: string
  saved: boolean
  verificationStatus:
    | 'RESOLVED'
    | 'STILL_NEEDS_REVIEW'
    | 'VERIFIED_EXCEPTION'
    | 'SAVED_RECHECK_PENDING'
    | string
  outcomeLabel: string
  updatedCheckCount: number
  message: string
  historyId: number | null
}

export interface ResolutionHistoryItem {
  id: number
  correlationId: string
  actorUsername: string
  checkId: string
  checkTitle: string
  entityType: string
  recordKey: string
  recordLabel: string
  actionType: string
  reason: string
  outcome: string
  createdAt: string
}

export interface PagedResolutionHistoryResponse {
  totalElements: number
  page: number
  size: number
  totalPages: number
  items: ResolutionHistoryItem[]
}

export interface SchemaImpact {
  suggestedFlywayVersion: string
  collidesWithExistingTableOrColumn: boolean
  affectedJpaOrJdbcWarnings: string[]
  rollbackAndGrantChecklist: string[]
}

export interface SchemaDraft {
  id: string
  targetTable: string
  operationType: 'ADD_NULLABLE_COLUMN' | 'ADD_FOREIGN_KEY' | 'NEW_CATALOG_TABLE' | 'STAGED_RENAME_PLAN'
  identifier: string
  dataType: string | null
  referenceTable: string | null
  referenceColumn: string | null
  migrationFilename: string
  sqlPreview: string
  impact: SchemaImpact
  status: 'DRAFT' | 'EXPORTED' | 'VERIFIED_IN_DB'
  createdBy: string
  verifiedAt: string | null
  createdAt: string
}

export interface AuditEventItem {
  id: number
  correlationId: string
  actorUsername: string
  installationId: string
  eventType: string
  resourceType: string
  resourceKey: string
  action: string
  beforeSnapshot: unknown
  afterSnapshot: unknown
  changeReason: string | null
  outcome: string
  createdAt: string
}

export interface PagedAuditResponse {
  items: AuditEventItem[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export interface AdminApiErrorPayload {
  status: number
  error: string
  message: string
  correlationId?: string
  fieldErrors?: Record<string, string>
  currentRevision?: number
  currentState?: Record<string, unknown>
}
