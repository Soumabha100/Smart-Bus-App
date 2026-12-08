import { useEffect, useRef, useState, type FC, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bot,
  Loader2,
  Menu,
  MessageSquarePlus,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import {
  fetchAiSuggestions,
  type AiSuggestionGroup,
  type SearchPrefill,
} from '../api/aiApi';
import { isBackendAuthSession } from '../api/profileApi';
import { AiConversationSidebar } from '../components/ai/AiConversationSidebar';
import { AiMessageContent } from '../components/ai/AiMessageContent';
import { useAuth } from '../context/useAuth';
import { useAiChatHistory } from '../hooks/useAiChatHistory';

const DEFAULT_STARTER_GROUPS: AiSuggestionGroup[] = [
  {
    category: 'Bus Routes & Connections',
    prompts: [
      'How can I travel from Kolkata to Darjeeling by bus?',
      'Are there buses available from Kolkata to Digha?',
      'Which bus should I take to reach Esplanade?',
    ],
  },
  {
    category: 'Fares & Schedules',
    prompts: [
      'What is the cheapest bus from Kolkata to Digha?',
      'Compare government and private bus fares from Kolkata to Siliguri',
      'What time does the first bus depart from Kolkata to Digha?',
    ],
  },
  {
    category: 'Booking & Policies',
    prompts: [
      'How can I book a bus ticket?',
      'How can I cancel my ticket?',
      'What information is required for booking?',
    ],
  },
];

const AskAiWorkspace: FC = () => {
  const navigate = useNavigate();
  const [input, setInput] = useState('');
  const [suggestionGroups, setSuggestionGroups] = useState<AiSuggestionGroup[]>(DEFAULT_STARTER_GROUPS);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const streamEndRef = useRef<HTMLDivElement>(null);

  const {
    conversations,
    activeConversationId,
    messages,
    isSending,
    isAuthenticated,
    isBackendAccount,
    isLoadingList,
    isLoadingMore,
    isLoadingMessages,
    hasNextPage,
    importableGuestCount,
    isImportingGuestHistory,
    startNewConversation,
    selectConversation,
    sendMessage,
    renameConversation,
    deleteConversation,
    loadMoreConversations,
    importGuestHistory,
    dismissGuestImport,
  } = useAiChatHistory();

  useEffect(() => {
    const controller = new AbortController();
    fetchAiSuggestions(controller.signal)
      .then((groups) => {
        if (!controller.signal.aborted && groups.length > 0) {
          setSuggestionGroups(groups);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isSending, activeConversationId]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput('');
    void sendMessage(trimmed);
  };

  const handleSelectPrompt = (prompt: string) => {
    if (isSending) return;
    void sendMessage(prompt);
  };

  const handleApplyPrefillToHomeSearch = (prefill: SearchPrefill) => {
    const params = new URLSearchParams();
    if (prefill.from) params.set('from', prefill.from);
    if (prefill.to) params.set('to', prefill.to);
    if (prefill.date) params.set('date', prefill.date);
    navigate(`/${params.toString() ? `?${params.toString()}` : ''}`, {
      state: {
        from: prefill.from ?? undefined,
        to: prefill.to ?? undefined,
        date: prefill.date ?? undefined,
        budget: prefill.maxPrice ?? undefined,
      },
    });
  };

  const activeSummary = conversations.find((c) => c.id === activeConversationId);
  const showWelcomeCards =
    !activeConversationId || (messages.length <= 1 && messages[0]?.id === 'welcome-1');

  return (
    <section className="w-full bg-[#0B1020] text-[#F8FAFC] font-[var(--font-inter)] border-t border-white/10">
      <div className="max-w-[1600px] mx-auto flex min-h-[calc(100dvh-5rem)] lg:h-[calc(100dvh-5rem)] overflow-hidden">
        {/* Persistent History Sidebar */}
        <AiConversationSidebar
          conversations={conversations}
          activeConversationId={activeConversationId}
          isAuthenticated={isAuthenticated}
          isBackendAccount={isBackendAccount}
          isLoadingList={isLoadingList}
          hasNextPage={hasNextPage}
          isLoadingMore={isLoadingMore}
          importableGuestCount={importableGuestCount}
          isImportingGuestHistory={isImportingGuestHistory}
          isMobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onNewConversation={startNewConversation}
          onSelectConversation={(id) => void selectConversation(id)}
          onRenameConversation={renameConversation}
          onDeleteConversation={deleteConversation}
          onLoadMore={loadMoreConversations}
          onImportGuestHistory={() => void importGuestHistory()}
          onDismissGuestImport={dismissGuestImport}
        />

        {/* Main Chat Workspace */}
        <div className="flex-1 min-w-0 flex flex-col bg-[#0B1020]">
          {/* Workspace Top Bar */}
          <header className="px-4 sm:px-6 py-3 bg-[#111827]/75 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label="Open conversations sidebar"
                className="lg:hidden w-9 h-9 rounded-xl bg-[#192235] border border-white/10 text-[#E2E8F0] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Menu className="w-4 h-4" />
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="font-[var(--font-sora)] text-sm sm:text-base font-bold text-white truncate">
                    {activeSummary ? activeSummary.title : 'Ask One Go Bus AI'}
                  </h1>
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#192235] border border-[#19C6B5]/30 text-[10px] font-semibold text-[#19C6B5] shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#19C6B5]" />
                    Catalog + Vector RAG
                  </span>
                </div>
                <p className="text-[11px] text-[#94A3B8] truncate">
                  {isAuthenticated && isBackendAccount
                    ? 'Conversations saved to your One Go Bus account'
                    : 'Guest mode · Saved locally in this browser'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!isAuthenticated && (
                <Link
                  to="/login"
                  className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-xl bg-[#192235] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#19C6B5] transition-colors"
                >
                  Sign in to sync
                </Link>
              )}
              <button
                type="button"
                onClick={startNewConversation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#192235] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#E2E8F0] hover:text-white transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5 text-[#FF8066]" />
                <span className="hidden sm:inline">New Chat</span>
              </button>
            </div>
          </header>

          {/* Messages & Welcome Content Stream */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
            <div className="max-w-4xl mx-auto space-y-6">
              {/* Welcome Hero & Starter Categories (Shown when starting a new conversation) */}
              {showWelcomeCards && (
                <div className="space-y-5">
                  <div className="text-center max-w-2xl mx-auto space-y-2.5">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#192235] text-[#FF8066] text-xs font-bold border border-[#FF8066]/30">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>One Go Bus AI Transit Assistant</span>
                    </div>
                    <h2 className="font-[var(--font-sora)] text-2xl sm:text-3xl font-bold text-white tracking-tight">
                      Plan Verified West Bengal Bus Journeys
                    </h2>
                    <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
                      Context-aware bus companion powered by live PostgreSQL catalog data &amp; Vector RAG knowledge retrieval.
                    </p>
                  </div>

                  {/* Starter Prompt Categories */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {suggestionGroups.slice(0, 3).map((group) => (
                      <div
                        key={group.category}
                        className="rounded-2xl p-3.5 bg-[#192235] border border-white/10 space-y-2.5"
                      >
                        <p className="font-[var(--font-sora)] text-[11px] font-bold uppercase tracking-wider text-[#19C6B5]">
                          {group.category}
                        </p>
                        <div className="flex flex-col gap-1.5">
                          {group.prompts.slice(0, 3).map((prompt) => (
                            <button
                              key={prompt}
                              type="button"
                              onClick={() => handleSelectPrompt(prompt)}
                              disabled={isSending}
                              className="text-left text-xs font-medium text-[#E2E8F0] hover:text-white transition-colors py-1.5 px-2.5 rounded-xl bg-[#0B1020]/70 hover:bg-[#0B1020] border border-white/5 hover:border-[#FF8066]/40 cursor-pointer disabled:opacity-50"
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Conversation Messages Stream */}
              {isLoadingMessages ? (
                <div className="flex items-center justify-center py-12 gap-2.5 text-sm text-[#94A3B8]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#19C6B5]" />
                  <span>Loading conversation messages...</span>
                </div>
              ) : (
                <div className="space-y-4">
                  {messages.map((m, idx) => (
                    <div
                      key={m.id}
                      className={`flex gap-3 items-start ${
                        m.sender === 'user' ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {m.sender === 'ai' && (
                        <div className="w-8 h-8 rounded-xl bg-[#192235] border border-[#19C6B5]/35 text-[#19C6B5] flex items-center justify-center shrink-0 mt-0.5">
                          <Bot className="w-4 h-4" />
                        </div>
                      )}

                      <div
                        className={`rounded-2xl p-3.5 sm:p-4 text-xs sm:text-sm ${
                          m.sender === 'user'
                            ? 'max-w-[85%] bg-[#FF8066] text-[#0B1020] font-medium shadow-xs'
                            : 'w-full max-w-[94%] bg-[#192235] text-[#E2E8F0] border border-white/10 shadow-xs'
                        }`}
                      >
                        {m.sender === 'user' ? (
                          <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                        ) : (
                          <AiMessageContent
                            text={m.text}
                            recommendations={m.recommendations}
                            informationSource={m.informationSource}
                            verificationNote={m.verificationNote}
                            lastUpdated={m.lastUpdated}
                            searchPrefill={m.searchPrefill}
                            followUpSuggestions={
                              idx === messages.length - 1 ? m.followUpSuggestions : []
                            }
                            theme="dark"
                            onSelectSuggestion={(q) => handleSelectPrompt(q)}
                            onApplyPrefill={handleApplyPrefillToHomeSearch}
                          />
                        )}
                      </div>

                      {m.sender === 'user' && (
                        <div className="w-8 h-8 rounded-xl bg-[#192235] border border-[#FF8066]/40 text-[#FF8066] flex items-center justify-center shrink-0 mt-0.5">
                          <User className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                  ))}

                  {isSending && (
                    <div className="flex gap-3 items-start justify-start">
                      <div className="w-8 h-8 rounded-xl bg-[#192235] border border-[#19C6B5]/35 text-[#19C6B5] flex items-center justify-center shrink-0">
                        <Bot className="w-4 h-4" />
                      </div>
                      <div className="rounded-2xl px-4 py-3 bg-[#192235] border border-white/10 text-xs text-[#CBD5E1] inline-flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#19C6B5]" />
                        <span>Checking verified One Go Bus schedules &amp; knowledge base...</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div ref={streamEndRef} />
            </div>
          </div>

          {/* Sticky Bottom Composer */}
          <div className="px-4 sm:px-6 lg:px-8 py-3.5 bg-[#111827]/90 border-t border-white/10 shrink-0">
            <form
              onSubmit={handleSubmit}
              className="max-w-4xl mx-auto flex items-center gap-2.5"
            >
              <label htmlFor="ask-ai-message-input" className="sr-only">
                Ask One Go Bus AI Assistant
              </label>
              <input
                id="ask-ai-message-input"
                type="text"
                aria-label="Ask One Go Bus AI Assistant"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={isSending || isLoadingMessages}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#192235] border border-white/15 text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#19C6B5] disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={isSending || isLoadingMessages || !input.trim()}
                aria-label="Send AI Query"
                className="min-h-[46px] px-4 sm:px-5 rounded-xl bg-[#FF8066] hover:bg-[#FF6E50] text-[#0B1020] transition-colors flex items-center justify-center gap-1.5 text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Ask</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};

export const AskAiPage: FC = () => {
  const { isAuthenticated, user } = useAuth();
  const isBackendAccount = isAuthenticated && isBackendAuthSession();
  const sessionKey = isBackendAccount ? `auth:${user?.id || user?.email || 'user'}` : 'guest';

  return <AskAiWorkspace key={sessionKey} />;
};

export default AskAiPage;
