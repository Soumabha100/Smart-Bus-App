import type {
  BusRecommendation,
  ConversationSummary,
  ImportGuestConversationPayload,
  SearchPrefill,
} from '../api/aiApi';

export interface AiChatTurn {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  createdAt?: string;
  recommendations?: BusRecommendation[];
  informationSource?: string;
  verificationNote?: string;
  lastUpdated?: string;
  searchPrefill?: SearchPrefill | null;
  followUpSuggestions?: string[];
}

export interface LocalGuestConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: AiChatTurn[];
}

export type ConversationGroupLabel = 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older';

export interface ConversationGroup<T extends ConversationSummary> {
  label: ConversationGroupLabel;
  items: T[];
}

export const GUEST_AI_HISTORY_STORAGE_KEY = 'onego_ai_guest_conversations_v1';
const MAX_GUEST_CONVERSATIONS = 40;
const MAX_TITLE_LENGTH = 80;

export const INITIAL_WELCOME_TURN: AiChatTurn = {
  id: 'welcome-1',
  sender: 'ai',
  text: 'Welcome to the **One Go Bus AI Assistant**.\nAsk me about West Bengal government (WBTC, SBSTC, NBSTC) & private bus routes, verified fares, departure timings, boarding hubs, interchange connections, or booking & cancellation policies.',
  followUpSuggestions: [
    'Are there buses available from Kolkata to Digha?',
    'How can I travel from Kolkata to Darjeeling by bus?',
    'What is the cheapest bus from Kolkata to Siliguri?',
  ],
};

const LEADING_PREFIXES = [
  'are there buses available from ',
  'are there any buses from ',
  'are there buses from ',
  'show me buses from ',
  'search buses from ',
  'find a bus from ',
  'find buses from ',
  'could you tell me ',
  'can you tell me ',
  'tell me about ',
  'how can i ',
  'how do i ',
  'how to ',
  'what are the ',
  'what is the ',
  'i want to ',
  'could you ',
  'can you ',
  'please ',
  'show me ',
  'find ',
];

const LOWERCASE_CONNECTORS = new Set([
  'to',
  'from',
  'and',
  'or',
  'in',
  'on',
  'at',
  'for',
  'of',
  'by',
  'via',
  'with',
]);

export function generateConversationTitle(prompt: string | null | undefined): string {
  if (!prompt || !prompt.trim()) {
    return 'New Conversation';
  }

  let cleaned = prompt
    .replaceAll(/[\r\n]+/g, ' ')
    .replaceAll(/[?!.]+$/g, '')
    .trim();

  const lower = cleaned.toLowerCase();
  for (const prefix of LEADING_PREFIXES) {
    if (lower.startsWith(prefix)) {
      cleaned = cleaned.slice(prefix.length).trim();
      break;
    }
  }

  if (!cleaned) {
    return 'New Conversation';
  }

  const words = cleaned.split(/\s+/).filter(Boolean);
  const formatted = words
    .map((word, idx) => {
      const lowerWord = word.toLowerCase();
      if (idx > 0 && LOWERCASE_CONNECTORS.has(lowerWord)) {
        return lowerWord;
      }
      if (word.length <= 4 && word === word.toUpperCase()) {
        return word;
      }
      return lowerWord.charAt(0).toUpperCase() + lowerWord.slice(1);
    })
    .join(' ');

  if (formatted.length > MAX_TITLE_LENGTH) {
    return `${formatted.slice(0, MAX_TITLE_LENGTH - 3).trim()}...`;
  }

  return formatted || 'New Conversation';
}

export function createGuestConversationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `guest-${crypto.randomUUID()}`;
  }
  return `guest-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function loadGuestConversations(): LocalGuestConversation[] {
  try {
    const raw = localStorage.getItem(GUEST_AI_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter((item): item is LocalGuestConversation => {
        return (
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as LocalGuestConversation).id === 'string' &&
          typeof (item as LocalGuestConversation).title === 'string' &&
          Array.isArray((item as LocalGuestConversation).messages)
        );
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch {
    return [];
  }
}

export function saveGuestConversations(conversations: LocalGuestConversation[]): void {
  try {
    const sorted = [...conversations]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, MAX_GUEST_CONVERSATIONS);
    localStorage.setItem(GUEST_AI_HISTORY_STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function removeGuestConversations(idsToRemove: string[]): LocalGuestConversation[] {
  const removeSet = new Set(idsToRemove);
  const remaining = loadGuestConversations().filter((c) => !removeSet.has(c.id));
  saveGuestConversations(remaining);
  return remaining;
}

export function guestToSummary(conv: LocalGuestConversation): ConversationSummary {
  const userAndAiTurns = conv.messages.filter((m) => m.id !== INITIAL_WELCOME_TURN.id);
  return {
    id: conv.id,
    title: conv.title,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
    messageCount: userAndAiTurns.length,
  };
}

export function getImportableGuestConversations(): LocalGuestConversation[] {
  return loadGuestConversations().filter((conv) =>
    conv.messages.some((msg) => msg.sender === 'user' && msg.text.trim().length > 0)
  );
}

export function toGuestImportPayloads(
  conversations: LocalGuestConversation[]
): ImportGuestConversationPayload[] {
  return conversations
    .slice(0, 25)
    .map((conv) => {
      const validMessages = conv.messages
        .filter((m) => m.id !== INITIAL_WELCOME_TURN.id && m.text.trim().length > 0)
        .slice(0, 100)
        .map((m) => ({
          role: (m.sender === 'user' ? 'USER' : 'ASSISTANT') as 'USER' | 'ASSISTANT',
          content: m.text.trim().slice(0, 4000),
          createdAt: m.createdAt || conv.createdAt,
        }));

      return {
        guestId: conv.id,
        title: conv.title,
        createdAt: conv.createdAt,
        updatedAt: conv.updatedAt,
        messages: validMessages,
      };
    })
    .filter((item) => item.messages.length > 0);
}

export function getDateGroupLabel(isoTimestamp: string): ConversationGroupLabel {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return 'Today';
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const itemStart = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
  const diffDays = Math.round((todayStart - itemStart) / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays <= 7) return 'Previous 7 Days';
  return 'Older';
}

export function groupConversationsByDate<T extends ConversationSummary>(
  conversations: T[]
): ConversationGroup<T>[] {
  const buckets: Record<ConversationGroupLabel, T[]> = {
    Today: [],
    Yesterday: [],
    'Previous 7 Days': [],
    Older: [],
  };

  const sorted = [...conversations].sort(
    (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime()
  );

  for (const conv of sorted) {
    const label = getDateGroupLabel(conv.updatedAt || conv.createdAt);
    buckets[label].push(conv);
  }

  const orderedLabels: ConversationGroupLabel[] = ['Today', 'Yesterday', 'Previous 7 Days', 'Older'];
  return orderedLabels
    .filter((label) => buckets[label].length > 0)
    .map((label) => ({
      label,
      items: buckets[label],
    }));
}
