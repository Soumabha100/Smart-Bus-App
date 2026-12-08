import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createAiConversation,
  deleteAiConversation,
  fetchAiConversationDetail,
  fetchAiConversations,
  importGuestAiConversations,
  renameAiConversation,
  resetAiChatSession,
  sendAiChatMessage,
  sendConversationMessage,
  type AiChatResponse,
  type ConversationSummary,
  type GuestContextTurn,
} from '../api/aiApi';
import { isBackendAuthSession } from '../api/profileApi';
import { useAuth } from '../context/useAuth';
import { toast } from '../context/ToastContext';
import {
  createGuestConversationId,
  generateConversationTitle,
  getImportableGuestConversations,
  guestToSummary,
  INITIAL_WELCOME_TURN,
  loadGuestConversations,
  removeGuestConversations,
  saveGuestConversations,
  toGuestImportPayloads,
  type AiChatTurn,
  type LocalGuestConversation,
} from '../utils/aiHistoryStorage';

const GUEST_ACTIVE_CONVERSATION_KEY = 'onego_ai_guest_active_id_v1';

let localTurnSeq = 0;
function nextTurnId(prefix: string): string {
  localTurnSeq += 1;
  return `${prefix}-${Date.now()}-${localTurnSeq}`;
}

function responseToAiTurn(response: AiChatResponse): AiChatTurn {
  return {
    id: nextTurnId('ai'),
    sender: 'ai',
    text: response.reply,
    createdAt: new Date().toISOString(),
    recommendations: response.recommendations,
    informationSource: response.informationSource,
    verificationNote: response.verificationNote,
    lastUpdated: response.lastUpdated,
    searchPrefill: response.searchPrefill,
    followUpSuggestions: response.followUpSuggestions,
  };
}

function readStoredActiveGuestId(): string | null {
  try {
    return localStorage.getItem(GUEST_ACTIVE_CONVERSATION_KEY);
  } catch {
    return null;
  }
}

function writeStoredActiveGuestId(id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(GUEST_ACTIVE_CONVERSATION_KEY, id);
    } else {
      localStorage.removeItem(GUEST_ACTIVE_CONVERSATION_KEY);
    }
  } catch {
    // Ignore storage error
  }
}

export function useAiChatHistory() {
  const { isAuthenticated } = useAuth();
  const isBackendAccount = isAuthenticated && isBackendAuthSession();

  // Authenticated state strictly in React memory (never written to localStorage)
  const [authConversations, setAuthConversations] = useState<ConversationSummary[]>([]);
  const [authPage, setAuthPage] = useState(0);
  const [authHasNext, setAuthHasNext] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState<boolean>(() => isBackendAccount);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const authTurnsCacheRef = useRef<Map<string, AiChatTurn[]>>(new Map());

  // Guest state persisted in localStorage
  const [guestConversations, setGuestConversations] = useState<LocalGuestConversation[]>(() =>
    isBackendAccount ? [] : loadGuestConversations()
  );

  // Active thread state
  const [activeConversationId, setActiveConversationId] = useState<string | null>(() => {
    if (isBackendAccount) return null;
    const saved = loadGuestConversations();
    const storedActive = readStoredActiveGuestId();
    if (storedActive && saved.some((c) => c.id === storedActive)) {
      return storedActive;
    }
    return null;
  });

  const [messages, setMessages] = useState<AiChatTurn[]>(() => {
    if (isBackendAccount) return [INITIAL_WELCOME_TURN];
    const saved = loadGuestConversations();
    const storedActive = readStoredActiveGuestId();
    const matched = storedActive ? saved.find((c) => c.id === storedActive) : undefined;
    return matched && matched.messages.length > 0 ? matched.messages : [INITIAL_WELCOME_TURN];
  });

  const [isSending, setIsSending] = useState(false);
  const [importDismissed, setImportDismissed] = useState(false);
  const [isImportingGuestHistory, setIsImportingGuestHistory] = useState(false);
  const [importableGuestCount, setImportableGuestCount] = useState<number>(() =>
    isBackendAccount ? getImportableGuestConversations().length : 0
  );

  const activeConvIdRef = useRef<string | null>(activeConversationId);
  const isBackendAccountRef = useRef<boolean>(isBackendAccount);
  const inFlightAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    activeConvIdRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    isBackendAccountRef.current = isBackendAccount;
  }, [isBackendAccount]);

  // Wipe in-memory authenticated cache and abort requests on unmount / auth session key transition
  useEffect(() => {
    const cache = authTurnsCacheRef.current;
    return () => {
      inFlightAbortRef.current?.abort();
      cache.clear();
    };
  }, []);

  // Sync guest active conversation pointer to localStorage when in guest mode
  useEffect(() => {
    if (!isBackendAccount) {
      writeStoredActiveGuestId(activeConversationId);
    }
  }, [activeConversationId, isBackendAccount]);

  const reloadAuthenticatedConversations = useCallback(async () => {
    if (!isBackendAccountRef.current) return;
    setIsLoadingList(true);
    try {
      const paged = await fetchAiConversations(0, 20);
      if (!isBackendAccountRef.current) return;
      setAuthConversations(paged.items);
      setAuthPage(paged.page);
      setAuthHasNext(paged.hasNext);
    } catch (err) {
      if (!isBackendAccountRef.current) return;
      const msg = err instanceof Error ? err.message : 'Unable to load conversation history.';
      toast.error(msg);
    } finally {
      setIsLoadingList(false);
    }
  }, []);

  // Listen for guest history imported via post-login modal
  useEffect(() => {
    if (!isBackendAccount) return;
    const handleImported = () => {
      setImportableGuestCount(getImportableGuestConversations().length);
      void reloadAuthenticatedConversations();
    };
    window.addEventListener('onego:ai-history-imported', handleImported);
    return () => window.removeEventListener('onego:ai-history-imported', handleImported);
  }, [isBackendAccount, reloadAuthenticatedConversations]);

  // Fetch initial authenticated conversations from PostgreSQL after mount
  useEffect(() => {
    if (!isBackendAccount) return;
    const controller = new AbortController();

    void (async () => {
      try {
        const paged = await fetchAiConversations(0, 20, controller.signal);
        if (controller.signal.aborted || !isBackendAccountRef.current) return;
        setAuthConversations(paged.items);
        setAuthPage(paged.page);
        setAuthHasNext(paged.hasNext);
      } catch (err) {
        if (controller.signal.aborted || !isBackendAccountRef.current) return;
        const msg = err instanceof Error ? err.message : 'Unable to load conversation history.';
        toast.error(msg);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingList(false);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [isBackendAccount]);

  const conversations: ConversationSummary[] = useMemo(() => {
    if (isBackendAccount) {
      return authConversations;
    }
    return guestConversations.map(guestToSummary);
  }, [authConversations, guestConversations, isBackendAccount]);

  const startNewConversation = useCallback(() => {
    inFlightAbortRef.current?.abort();
    inFlightAbortRef.current = null;
    setIsSending(false);
    activeConvIdRef.current = null;
    setActiveConversationId(null);
    setMessages([INITIAL_WELCOME_TURN]);
    if (!isBackendAccountRef.current) {
      writeStoredActiveGuestId(null);
    }
  }, []);

  const selectConversation = useCallback(
    async (conversationId: string) => {
      if (conversationId === activeConvIdRef.current && messages.length > 0) return;

      inFlightAbortRef.current?.abort();
      inFlightAbortRef.current = null;
      setIsSending(false);
      activeConvIdRef.current = conversationId;
      setActiveConversationId(conversationId);

      if (!isBackendAccount) {
        const found = guestConversations.find((c) => c.id === conversationId);
        setMessages(found && found.messages.length > 0 ? found.messages : [INITIAL_WELCOME_TURN]);
        return;
      }

      const cached = authTurnsCacheRef.current.get(conversationId);
      if (cached && cached.length > 0) {
        setMessages(cached);
      } else {
        setMessages([]);
      }

      setIsLoadingMessages(true);
      try {
        const detail = await fetchAiConversationDetail(conversationId);
        if (!isBackendAccountRef.current || activeConvIdRef.current !== conversationId) {
          return;
        }

        if (detail.messages.length === 0) {
          setMessages([INITIAL_WELCOME_TURN]);
          return;
        }

        const existingCache = authTurnsCacheRef.current.get(conversationId) || [];
        const hydrated: AiChatTurn[] = detail.messages.map((dto, idx) => {
          const cachedMatch =
            existingCache[idx]?.sender === (dto.role === 'USER' ? 'user' : 'ai') &&
            existingCache[idx]?.text === dto.content
              ? existingCache[idx]
              : undefined;

          return {
            id: dto.id,
            sender: dto.role === 'USER' ? 'user' : 'ai',
            text: dto.content,
            createdAt: dto.createdAt,
            recommendations: cachedMatch?.recommendations,
            informationSource: cachedMatch?.informationSource,
            verificationNote: cachedMatch?.verificationNote,
            lastUpdated: cachedMatch?.lastUpdated,
            searchPrefill: cachedMatch?.searchPrefill,
            followUpSuggestions: cachedMatch?.followUpSuggestions,
          };
        });

        authTurnsCacheRef.current.set(conversationId, hydrated);
        setMessages(hydrated);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load conversation.';
        toast.error(msg);
      } finally {
        if (activeConvIdRef.current === conversationId) {
          setIsLoadingMessages(false);
        }
      }
    },
    [guestConversations, isBackendAccount, messages.length]
  );

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isSending) return;

      const userTurn: AiChatTurn = {
        id: nextTurnId('usr'),
        sender: 'user',
        text: trimmed,
        createdAt: new Date().toISOString(),
      };

      const abortController = new AbortController();
      inFlightAbortRef.current = abortController;
      setIsSending(true);

      if (isBackendAccount) {
        let targetConvId = activeConvIdRef.current;

        const baseTurns = targetConvId
          ? messages.filter((t) => t.id !== INITIAL_WELCOME_TURN.id)
          : [];
        const nextTurnsAfterUser = [...baseTurns, userTurn];
        setMessages(nextTurnsAfterUser);

        try {
          if (!targetConvId) {
            const created = await createAiConversation({ initialMessage: trimmed });
            if (!isBackendAccountRef.current || abortController.signal.aborted) return;

            targetConvId = created.id;
            activeConvIdRef.current = targetConvId;
            setActiveConversationId(targetConvId);
            setAuthConversations((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
          }

          authTurnsCacheRef.current.set(targetConvId, nextTurnsAfterUser);

          const response = await sendConversationMessage(
            targetConvId,
            { message: trimmed },
            abortController.signal
          );
          if (!isBackendAccountRef.current || abortController.signal.aborted) return;

          const aiTurn = responseToAiTurn(response);
          const updatedTurns = [...nextTurnsAfterUser, aiTurn];
          authTurnsCacheRef.current.set(targetConvId, updatedTurns);

          if (activeConvIdRef.current === targetConvId) {
            setMessages(updatedTurns);
          }

          const nowIso = new Date().toISOString();
          setAuthConversations((prev) => {
            const match = prev.find((c) => c.id === targetConvId);
            if (!match) return prev;
            const updatedSummary: ConversationSummary = {
              ...match,
              updatedAt: nowIso,
              messageCount: updatedTurns.filter((t) => t.id !== INITIAL_WELCOME_TURN.id).length,
            };
            return [updatedSummary, ...prev.filter((c) => c.id !== targetConvId)];
          });
        } catch (err) {
          if (abortController.signal.aborted) return;
          const message =
            err instanceof Error
              ? err.message
              : 'Unable to reach the One Go Bus AI backend right now. Live bus schedules cannot be verified.';
          const errTurn: AiChatTurn = {
            id: nextTurnId('err'),
            sender: 'ai',
            text: message,
            verificationNote:
              'Live schedule and fare verification failed because the backend API did not respond.',
          };
          const updatedWithError = [...nextTurnsAfterUser, errTurn];
          if (targetConvId) {
            authTurnsCacheRef.current.set(targetConvId, updatedWithError);
          }
          if (activeConvIdRef.current === targetConvId) {
            setMessages(updatedWithError);
          }
        } finally {
          if (inFlightAbortRef.current === abortController) {
            inFlightAbortRef.current = null;
          }
          setIsSending(false);
        }
        return;
      }

      // Guest Mode (localStorage persistence)
      const nowIso = new Date().toISOString();
      let targetGuestId = activeConvIdRef.current;
      let existingGuest = targetGuestId
        ? guestConversations.find((c) => c.id === targetGuestId)
        : undefined;

      const priorNonWelcomeTurns = existingGuest
        ? existingGuest.messages.filter((m) => m.id !== INITIAL_WELCOME_TURN.id)
        : [];

      if (!existingGuest) {
        targetGuestId = createGuestConversationId();
        existingGuest = {
          id: targetGuestId,
          title: generateConversationTitle(trimmed),
          createdAt: nowIso,
          updatedAt: nowIso,
          messages: [],
        };
      }

      const recentContext: GuestContextTurn[] = priorNonWelcomeTurns.slice(-10).map((turn) => ({
        role: turn.sender === 'user' ? 'USER' : 'ASSISTANT',
        content: turn.text,
      }));

      const nextGuestMessages = [...priorNonWelcomeTurns, userTurn];
      const updatedGuestAfterUser: LocalGuestConversation = {
        ...existingGuest,
        title:
          existingGuest.title === 'New Conversation'
            ? generateConversationTitle(trimmed)
            : existingGuest.title,
        updatedAt: nowIso,
        messages: nextGuestMessages,
      };

      activeConvIdRef.current = targetGuestId;
      setActiveConversationId(targetGuestId);
      setMessages(nextGuestMessages);

      setGuestConversations((prev) => {
        const next = [updatedGuestAfterUser, ...prev.filter((c) => c.id !== targetGuestId)];
        saveGuestConversations(next);
        return next;
      });

      try {
        const response = await sendAiChatMessage(
          {
            message: trimmed,
            conversationId: targetGuestId ?? undefined,
            recentContext,
          },
          abortController.signal
        );
        if (abortController.signal.aborted) return;

        const aiTurn = responseToAiTurn(response);
        const completeTurns = [...nextGuestMessages, aiTurn];

        setGuestConversations((prev) => {
          const current = prev.find((c) => c.id === targetGuestId);
          const finishedConv: LocalGuestConversation = {
            ...(current || updatedGuestAfterUser),
            updatedAt: new Date().toISOString(),
            messages: completeTurns,
          };
          const next = [finishedConv, ...prev.filter((c) => c.id !== targetGuestId)];
          saveGuestConversations(next);
          return next;
        });

        if (activeConvIdRef.current === targetGuestId) {
          setMessages(completeTurns);
        }
      } catch (err) {
        if (abortController.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to reach the One Go Bus AI backend right now. Live bus schedules cannot be verified.';
        const errTurn: AiChatTurn = {
          id: nextTurnId('err'),
          sender: 'ai',
          text: message,
          verificationNote:
            'Live schedule and fare verification failed because the backend API did not respond.',
        };
        const turnsWithErr = [...nextGuestMessages, errTurn];
        setGuestConversations((prev) => {
          const current = prev.find((c) => c.id === targetGuestId);
          const nextConv: LocalGuestConversation = {
            ...(current || updatedGuestAfterUser),
            updatedAt: new Date().toISOString(),
            messages: turnsWithErr,
          };
          const next = [nextConv, ...prev.filter((c) => c.id !== targetGuestId)];
          saveGuestConversations(next);
          return next;
        });
        if (activeConvIdRef.current === targetGuestId) {
          setMessages(turnsWithErr);
        }
      } finally {
        if (inFlightAbortRef.current === abortController) {
          inFlightAbortRef.current = null;
        }
        setIsSending(false);
      }
    },
    [guestConversations, isBackendAccount, isSending, messages]
  );

  const renameConversation = useCallback(
    async (conversationId: string, newTitle: string) => {
      const trimmed = newTitle.trim();
      if (!trimmed) return;

      if (isBackendAccount) {
        try {
          const updated = await renameAiConversation(conversationId, { title: trimmed });
          setAuthConversations((prev) =>
            prev.map((c) => (c.id === conversationId ? updated : c))
          );
          toast.success('Conversation renamed');
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Unable to rename conversation');
        }
        return;
      }

      setGuestConversations((prev) => {
        const next = prev.map((c) =>
          c.id === conversationId
            ? { ...c, title: trimmed, updatedAt: new Date().toISOString() }
            : c
        );
        saveGuestConversations(next);
        return next;
      });
    },
    [isBackendAccount]
  );

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      if (isBackendAccount) {
        try {
          await deleteAiConversation(conversationId);
          authTurnsCacheRef.current.delete(conversationId);
          setAuthConversations((prev) => prev.filter((c) => c.id !== conversationId));

          if (activeConvIdRef.current === conversationId) {
            activeConvIdRef.current = null;
            setActiveConversationId(null);
            setMessages([INITIAL_WELCOME_TURN]);
          }
          toast.success('Conversation deleted');
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Unable to delete conversation');
        }
        return;
      }

      void resetAiChatSession(conversationId);
      setGuestConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== conversationId);
        saveGuestConversations(remaining);
        if (activeConvIdRef.current === conversationId) {
          const fallback = remaining[0];
          if (fallback) {
            activeConvIdRef.current = fallback.id;
            setActiveConversationId(fallback.id);
            setMessages(fallback.messages.length > 0 ? fallback.messages : [INITIAL_WELCOME_TURN]);
          } else {
            activeConvIdRef.current = null;
            setActiveConversationId(null);
            setMessages([INITIAL_WELCOME_TURN]);
          }
        }
        return remaining;
      });
    },
    [isBackendAccount]
  );

  const importGuestHistory = useCallback(async () => {
    if (!isBackendAccount || isImportingGuestHistory) return;
    const importable = getImportableGuestConversations();
    if (importable.length === 0) {
      setImportableGuestCount(0);
      return;
    }

    setIsImportingGuestHistory(true);

    try {
      const payloads = toGuestImportPayloads(importable);
      if (payloads.length === 0) {
        setImportableGuestCount(0);
        return;
      }

      const result = await importGuestAiConversations(payloads);

      // Only clear guest conversations from localStorage after import succeeds
      const importedIds = importable.slice(0, 25).map((c) => c.id);
      const remaining = removeGuestConversations(importedIds);
      setGuestConversations(remaining);
      setImportableGuestCount(
        remaining.filter((c) => c.messages.some((m) => m.sender === 'user')).length
      );
      try {
        sessionStorage.removeItem('onego_ai_import_pending');
      } catch {
        // Ignore
      }
      await reloadAuthenticatedConversations();

      if (result.importedCount > 0) {
        toast.success(
          `Saved ${result.importedCount} guest conversation${result.importedCount > 1 ? 's' : ''} to your account`
        );
      } else {
        toast.info('Your guest conversations are already synced to your account.');
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Unable to import guest history. Your local history was preserved.'
      );
    } finally {
      setIsImportingGuestHistory(false);
    }
  }, [isBackendAccount, isImportingGuestHistory, reloadAuthenticatedConversations]);

  const dismissGuestImport = useCallback(() => {
    setImportDismissed(true);
  }, []);

  const loadMoreConversations = useCallback(() => {
    if (!isBackendAccount || !authHasNext || isLoadingMore) return;
    setIsLoadingMore(true);
    void (async () => {
      try {
        const paged = await fetchAiConversations(authPage + 1, 20);
        if (!isBackendAccountRef.current) return;
        setAuthConversations((prev) => {
          const existingIds = new Set(prev.map((c) => c.id));
          return [...prev, ...paged.items.filter((c) => !existingIds.has(c.id))];
        });
        setAuthPage(paged.page);
        setAuthHasNext(paged.hasNext);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Unable to load older conversations.');
      } finally {
        setIsLoadingMore(false);
      }
    })();
  }, [authHasNext, authPage, isBackendAccount, isLoadingMore]);

  return {
    conversations,
    activeConversationId,
    messages,
    isSending,
    isAuthenticated,
    isBackendAccount,
    isLoadingList,
    isLoadingMore,
    isLoadingMessages,
    hasNextPage: isBackendAccount && authHasNext,
    importableGuestCount: importDismissed ? 0 : importableGuestCount,
    isImportingGuestHistory,
    startNewConversation,
    selectConversation,
    sendMessage,
    renameConversation,
    deleteConversation,
    loadMoreConversations,
    importGuestHistory,
    dismissGuestImport,
  };
}
