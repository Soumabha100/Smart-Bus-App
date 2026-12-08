import { useMemo, useState, type FC, type KeyboardEvent } from 'react';
import {
  Check,
  History,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ConversationSummary } from '../../api/aiApi';
import { groupConversationsByDate } from '../../utils/aiHistoryStorage';

interface AiConversationSidebarProps {
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  isAuthenticated: boolean;
  isBackendAccount: boolean;
  isLoadingList: boolean;
  hasNextPage: boolean;
  isLoadingMore: boolean;
  importableGuestCount: number;
  isImportingGuestHistory: boolean;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onNewConversation: () => void;
  onSelectConversation: (conversationId: string) => void;
  onRenameConversation: (conversationId: string, newTitle: string) => Promise<void> | void;
  onDeleteConversation: (conversationId: string) => Promise<void> | void;
  onLoadMore: () => void;
  onImportGuestHistory: () => void;
  onDismissGuestImport: () => void;
}

export const AiConversationSidebar: FC<AiConversationSidebarProps> = ({
  conversations,
  activeConversationId,
  isAuthenticated,
  isBackendAccount,
  isLoadingList,
  hasNextPage,
  isLoadingMore,
  importableGuestCount,
  isImportingGuestHistory,
  isMobileOpen,
  onCloseMobile,
  onNewConversation,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onLoadMore,
  onImportGuestHistory,
  onDismissGuestImport,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  const filteredConversations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return conversations;
    return conversations.filter((conv) => conv.title.toLowerCase().includes(query));
  }, [conversations, searchQuery]);

  const grouped = useMemo(
    () => groupConversationsByDate(filteredConversations),
    [filteredConversations]
  );

  const startRename = (conv: ConversationSummary) => {
    setConfirmDeleteId(null);
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const commitRename = async () => {
    if (!editingId) return;
    const trimmed = editingTitle.trim();
    const targetId = editingId;
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    setMutatingId(targetId);
    try {
      await onRenameConversation(targetId, trimmed);
      setEditingId(null);
    } finally {
      setMutatingId(null);
    }
  };

  const handleRenameKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void commitRename();
    } else if (e.key === 'Escape') {
      setEditingId(null);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    setMutatingId(id);
    try {
      await onDeleteConversation(id);
      setConfirmDeleteId(null);
    } finally {
      setMutatingId(null);
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#111827] text-[#F8FAFC] border-r border-white/10">
      {/* Branding & Session Header */}
      <div className="px-4 pt-4 pb-3 border-b border-white/10 space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#192235] border border-[#FF8066]/35 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#FF8066]" />
            </div>
            <div className="min-w-0">
              <p className="font-[var(--font-sora)] text-sm font-bold text-white truncate">
                One Go Bus AI
              </p>
              <div className="flex items-center gap-1.5 text-[11px]">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isAuthenticated && isBackendAccount ? 'bg-[#19C6B5]' : 'bg-[#FF8066]'
                  }`}
                />
                <span className="text-[#94A3B8] truncate">
                  {isAuthenticated && isBackendAccount
                    ? 'Synced to Account'
                    : 'Guest Local History'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close conversation sidebar"
            className="lg:hidden w-8 h-8 rounded-lg bg-[#192235] text-[#CBD5E1] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* New Conversation Button */}
        <button
          type="button"
          onClick={() => {
            onNewConversation();
            onCloseMobile();
          }}
          className="w-full min-h-[40px] px-3.5 rounded-xl bg-[#FF8066] hover:bg-[#FF6E50] text-[#0B1020] font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Conversation</span>
        </button>

        {/* Search Conversations */}
        <div className="relative">
          <label htmlFor="ai-conversation-search" className="sr-only">
            Search conversations
          </label>
          <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="ai-conversation-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search conversations"
            className="w-full min-h-[36px] pl-8 pr-8 rounded-xl bg-[#192235] border border-white/10 text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#19C6B5]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Optional Guest History Import Banner */}
        {isAuthenticated && isBackendAccount && importableGuestCount > 0 && (
          <div className="rounded-xl bg-[#192235] border border-[#19C6B5]/35 p-2.5 space-y-2">
            <div className="flex items-start gap-2">
              <Upload className="w-3.5 h-3.5 text-[#19C6B5] shrink-0 mt-0.5" />
              <p className="text-[11px] leading-snug text-[#E2E8F0]">
                {importableGuestCount} guest conversation{importableGuestCount > 1 ? 's' : ''} found on this device.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onImportGuestHistory}
                disabled={isImportingGuestHistory}
                className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#19C6B5] hover:bg-[#14b1a2] text-[#0B1020] font-bold text-[11px] inline-flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isImportingGuestHistory ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Importing...</span>
                  </>
                ) : (
                  <span>Import to Account</span>
                )}
              </button>
              <button
                type="button"
                onClick={onDismissGuestImport}
                disabled={isImportingGuestHistory}
                className="py-1.5 px-2.5 rounded-lg bg-[#0B1020] hover:bg-white/10 text-[#94A3B8] hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Grouped Recent Conversations List */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {isLoadingList ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#94A3B8]">
            <Loader2 className="w-4 h-4 animate-spin text-[#19C6B5]" />
            <span>Loading conversations...</span>
          </div>
        ) : grouped.length === 0 ? (
          <div className="px-3 py-8 text-center space-y-2">
            <History className="w-6 h-6 text-[#64748B] mx-auto" />
            <p className="text-xs font-medium text-[#CBD5E1]">
              {searchQuery.trim()
                ? 'No matching conversations'
                : 'No saved conversations yet'}
            </p>
            <p className="text-[11px] text-[#64748B]">
              {searchQuery.trim()
                ? 'Try a different route or topic keyword.'
                : 'Send a message to start a saved thread.'}
            </p>
          </div>
        ) : (
          grouped.map((group) => (
            <div key={group.label} className="space-y-1">
              <p className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                {group.label}
              </p>

              <div className="space-y-1">
                {group.items.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  const isEditing = editingId === conv.id;
                  const isDeletingConfirm = confirmDeleteId === conv.id;
                  const isBusy = mutatingId === conv.id;

                  return (
                    <div
                      key={conv.id}
                      className={`group relative rounded-xl transition-colors border ${
                        isActive
                          ? 'bg-[#192235] border-[#FF8066]/45 text-white'
                          : 'bg-transparent border-transparent hover:bg-[#192235]/70 text-[#CBD5E1]'
                      }`}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-[#FF8066]"
                        />
                      )}

                      {isEditing ? (
                        <div className="flex items-center gap-1 p-1.5">
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={handleRenameKeyDown}
                            aria-label="Conversation title"
                            autoFocus
                            disabled={isBusy}
                            className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[#0B1020] border border-[#19C6B5]/50 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void commitRename()}
                            disabled={isBusy || !editingTitle.trim()}
                            aria-label="Save title"
                            className="w-6 h-6 rounded-md bg-[#19C6B5]/20 text-[#19C6B5] hover:bg-[#19C6B5] hover:text-[#0B1020] flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            disabled={isBusy}
                            aria-label="Cancel rename"
                            className="w-6 h-6 rounded-md bg-white/5 text-[#94A3B8] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : isDeletingConfirm ? (
                        <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px]">
                          <span className="text-[#FF8066] font-semibold truncate">
                            Delete chat?
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleConfirmDelete(conv.id)}
                              disabled={isBusy}
                              aria-label="Confirm delete conversation"
                              className="px-2 py-0.5 rounded bg-[#FF8066] text-[#0B1020] font-bold cursor-pointer"
                            >
                              {isBusy ? '...' : 'Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              disabled={isBusy}
                              aria-label="Cancel delete conversation"
                              className="px-2 py-0.5 rounded bg-[#0B1020] text-[#94A3B8] hover:text-white cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 px-2.5 py-2">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectConversation(conv.id);
                              onCloseMobile();
                            }}
                            className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                          >
                            <MessageSquare
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isActive ? 'text-[#FF8066]' : 'text-[#64748B]'
                              }`}
                            />
                            <span className="text-xs font-medium truncate">
                              {conv.title}
                            </span>
                          </button>

                          <div
                            className={`flex items-center gap-0.5 shrink-0 transition-opacity ${
                              isActive
                                ? 'opacity-100'
                                : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                startRename(conv);
                              }}
                              aria-label={`Rename ${conv.title}`}
                              className="w-6 h-6 rounded-md hover:bg-white/10 text-[#94A3B8] hover:text-[#19C6B5] flex items-center justify-center cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingId(null);
                                setConfirmDeleteId(conv.id);
                              }}
                              aria-label={`Delete ${conv.title}`}
                              className="w-6 h-6 rounded-md hover:bg-white/10 text-[#94A3B8] hover:text-[#FF8066] flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}

        {hasNextPage && (
          <button
            type="button"
            onClick={onLoadMore}
            disabled={isLoadingMore}
            className="w-full py-2 rounded-xl bg-[#192235] hover:bg-white/10 text-xs font-semibold text-[#19C6B5] border border-white/10 flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            {isLoadingMore ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Loading older chats...</span>
              </>
            ) : (
              <span>Load older conversations</span>
            )}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Permanent Sidebar */}
      <aside className="hidden lg:block w-[300px] xl:w-[320px] shrink-0 h-full">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Close sidebar overlay"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
          />
          <aside className="relative z-10 w-[85vw] max-w-[320px] h-full shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};
