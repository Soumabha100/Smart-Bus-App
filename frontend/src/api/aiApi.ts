import { isBackendAuthSession } from './profileApi';
import { tokenStorage } from '../utils/tokenStorage';

export interface BusRecommendation {
  routeId: string;
  routeNumber: string;
  busName: string;
  operatorName: string;
  serviceType: 'Government' | 'Private' | string;
  departure: string;
  arrival: string;
  lastDeparture: string;
  boardingPoint: string;
  droppingPoint: string;
  fareInr: number | null;
  duration: string;
  frequency: string;
  coachType: string;
  isAc: boolean;
  seatType: string;
  viaSummary: string | null;
  verificationStatus: string;
  bookableOnline: boolean;
  source: string;
  lastUpdated: string;
}

export interface SearchPrefill {
  from: string | null;
  to: string | null;
  date: string | null;
  maxPrice: number | null;
  isAc: boolean | null;
  serviceType: string | null;
}

export interface GuestContextTurn {
  role: 'USER' | 'ASSISTANT';
  content: string;
}

export interface AiChatRequest {
  message: string;
  conversationId?: string;
  originContext?: string;
  destinationContext?: string;
  dateContext?: string;
  recentContext?: GuestContextTurn[];
}

export interface AiChatResponse {
  conversationId: string;
  reply: string;
  intent: string;
  informationSource: string;
  verificationNote: string;
  lastUpdated: string;
  awaitingClarification: boolean;
  missingSlot: string | null;
  searchPrefill: SearchPrefill | null;
  recommendations: BusRecommendation[];
  followUpSuggestions: string[];
}

export interface AiSuggestionGroup {
  category: string;
  prompts: string[];
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

export interface PagedConversationsResponse {
  items: ConversationSummary[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface ChatMessageDto {
  id: string;
  conversationId: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  createdAt: string;
}

export interface ConversationDetailResponse {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  messages: ChatMessageDto[];
}

export interface CreateConversationPayload {
  title?: string;
  initialMessage?: string;
}

export interface RenameConversationPayload {
  title: string;
}

export interface SendConversationMessagePayload {
  message: string;
  originContext?: string;
  destinationContext?: string;
  dateContext?: string;
}

export interface ImportGuestMessagePayload {
  role: 'USER' | 'ASSISTANT';
  content: string;
  createdAt?: string;
}

export interface ImportGuestConversationPayload {
  guestId?: string;
  title?: string;
  createdAt?: string;
  updatedAt?: string;
  messages: ImportGuestMessagePayload[];
}

export interface ImportGuestConversationsResponse {
  importedCount: number;
  skippedDuplicateCount: number;
  conversations: ConversationSummary[];
}

function buildOptionalAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (isBackendAuthSession()) {
    const token = tokenStorage.getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  return headers;
}

async function parseAiApiResponse<T>(
  response: Response,
  fallback: string,
  requiresAuth = false
): Promise<T> {
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    throw new Error(
      'One Go Bus backend server is currently unreachable. Live bus schedules and fares cannot be verified until the Spring Boot server is running on port 8080.'
    );
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (
      requiresAuth &&
      (response.status === 401 || response.status === 403) &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(new Event('onego:auth-expired'));
    }
    const err = new Error(data?.message || data?.error || `${fallback} (${response.status})`) as Error & {
      status?: number;
    };
    err.status = response.status;
    throw err;
  }

  return data as T;
}

export async function sendAiChatMessage(
  payload: AiChatRequest,
  signal?: AbortSignal
): Promise<AiChatResponse> {
  const response = await fetch('/api/v1/ai/chat', {
    method: 'POST',
    headers: buildOptionalAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
    signal,
  });

  return parseAiApiResponse<AiChatResponse>(response, 'AI request failed');
}

export async function resetAiChatSession(conversationId: string): Promise<void> {
  try {
    await fetch('/api/v1/ai/reset', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ conversationId }),
    });
  } catch {
    // Non-fatal reset failure
  }
}

export async function fetchAiSuggestions(signal?: AbortSignal): Promise<AiSuggestionGroup[]> {
  const response = await fetch('/api/v1/ai/suggestions', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) {
    return [];
  }
  return (await response.json()) as AiSuggestionGroup[];
}

export async function fetchAiConversations(
  page = 0,
  size = 20,
  signal?: AbortSignal
): Promise<PagedConversationsResponse> {
  const params = new URLSearchParams({
    page: String(page),
    size: String(size),
  });
  const response = await fetch(`/api/v1/ai/conversations?${params.toString()}`, {
    method: 'GET',
    headers: buildOptionalAuthHeaders(),
    credentials: 'include',
    signal,
  });

  return parseAiApiResponse<PagedConversationsResponse>(response, 'Failed to load conversations', true);
}

export async function createAiConversation(
  payload: CreateConversationPayload = {}
): Promise<ConversationSummary> {
  const response = await fetch('/api/v1/ai/conversations', {
    method: 'POST',
    headers: buildOptionalAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });

  return parseAiApiResponse<ConversationSummary>(response, 'Failed to create conversation', true);
}

export async function fetchAiConversationDetail(
  conversationId: string,
  signal?: AbortSignal
): Promise<ConversationDetailResponse> {
  const response = await fetch(`/api/v1/ai/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'GET',
    headers: buildOptionalAuthHeaders(),
    credentials: 'include',
    signal,
  });

  return parseAiApiResponse<ConversationDetailResponse>(response, 'Failed to load conversation history', true);
}

export async function renameAiConversation(
  conversationId: string,
  payload: RenameConversationPayload
): Promise<ConversationSummary> {
  const response = await fetch(`/api/v1/ai/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'PATCH',
    headers: buildOptionalAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });

  return parseAiApiResponse<ConversationSummary>(response, 'Failed to rename conversation', true);
}

export async function deleteAiConversation(conversationId: string): Promise<void> {
  const response = await fetch(`/api/v1/ai/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'DELETE',
    headers: buildOptionalAuthHeaders(),
    credentials: 'include',
  });

  if (response.status === 204) {
    return;
  }

  await parseAiApiResponse<unknown>(response, 'Failed to delete conversation', true);
}

export async function sendConversationMessage(
  conversationId: string,
  payload: SendConversationMessagePayload,
  signal?: AbortSignal
): Promise<AiChatResponse> {
  const response = await fetch(
    `/api/v1/ai/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: 'POST',
      headers: buildOptionalAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(payload),
      signal,
    }
  );

  return parseAiApiResponse<AiChatResponse>(response, 'AI request failed', true);
}

export async function importGuestAiConversations(
  conversations: ImportGuestConversationPayload[]
): Promise<ImportGuestConversationsResponse> {
  const response = await fetch('/api/v1/ai/conversations/import', {
    method: 'POST',
    headers: buildOptionalAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ conversations }),
  });

  return parseAiApiResponse<ImportGuestConversationsResponse>(
    response,
    'Failed to import guest conversations',
    true
  );
}
