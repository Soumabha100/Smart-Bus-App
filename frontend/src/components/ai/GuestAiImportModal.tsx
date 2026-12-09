import { useEffect, useState, type FC } from 'react';
import { Loader2, MessageSquare, Sparkles, Upload, X } from 'lucide-react';
import { importGuestAiConversations } from '../../api/aiApi';
import { isBackendAuthSession } from '../../api/profileApi';
import { useAuth } from '../../context/useAuth';
import { toast } from '../../context/ToastContext';
import {
  getImportableGuestConversations,
  removeGuestConversations,
  toGuestImportPayloads,
  type LocalGuestConversation,
} from '../../utils/aiHistoryStorage';

const GUEST_IMPORT_PENDING_KEY = 'onego_ai_import_pending';

function readPendingGuestList(isAuth: boolean): LocalGuestConversation[] {
  if (!isAuth || !isBackendAuthSession()) return [];
  try {
    if (sessionStorage.getItem(GUEST_IMPORT_PENDING_KEY) !== '1') return [];
  } catch {
    return [];
  }
  return getImportableGuestConversations();
}

export const GuestAiImportModal: FC = () => {
  const { isAuthenticated } = useAuth();
  const [pendingConversations, setPendingConversations] = useState<LocalGuestConversation[]>(() =>
    readPendingGuestList(isAuthenticated)
  );
  const [isImporting, setIsImporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const syncPending = () => {
      setErrorMessage(null);
      setPendingConversations(readPendingGuestList(isAuthenticated));
    };

    window.addEventListener('onego:guest-import-available', syncPending);
    window.addEventListener('onego:auth-expired', syncPending);
    window.addEventListener('onego:ai-history-imported', syncPending);
    return () => {
      window.removeEventListener('onego:guest-import-available', syncPending);
      window.removeEventListener('onego:auth-expired', syncPending);
      window.removeEventListener('onego:ai-history-imported', syncPending);
    };
  }, [isAuthenticated]);

  const clearPendingFlag = () => {
    try {
      sessionStorage.removeItem(GUEST_IMPORT_PENDING_KEY);
    } catch {
      // Ignore storage error
    }
    setPendingConversations([]);
    setErrorMessage(null);
  };

  if (!isAuthenticated || pendingConversations.length === 0) {
    return null;
  }

  const handleImport = async () => {
    if (isImporting) return;
    setIsImporting(true);
    setErrorMessage(null);

    try {
      const payloads = toGuestImportPayloads(pendingConversations);
      const response = await importGuestAiConversations(payloads);

      // Remove guest history ONLY after import succeeds on backend
      const importedGuestIds = pendingConversations.slice(0, 25).map((c) => c.id);
      removeGuestConversations(importedGuestIds);
      clearPendingFlag();
      window.dispatchEvent(new Event('onego:ai-history-imported'));

      if (response.importedCount > 0) {
        toast.success(
          `Saved ${response.importedCount} AI conversation${response.importedCount > 1 ? 's' : ''} to your account`
        );
      } else {
        toast.info('Your previous guest conversations were already saved in your account.');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to save guest conversations right now. Your local history has been kept safe.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1020]/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-ai-import-title"
    >
      <div className="w-full max-w-[460px] rounded-3xl bg-[#111827] border border-white/15 text-[#F8FAFC] shadow-2xl overflow-hidden">
        <div className="px-6 pt-5 pb-4 border-b border-white/10 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#192235] border border-[#FF8066]/40 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#FF8066]" />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#19C6B5]">
                One Go Bus AI Sync
              </span>
              <h2
                id="guest-ai-import-title"
                className="font-[var(--font-sora)] text-base font-bold text-white leading-snug mt-0.5"
              >
                Would you like to save your previous AI conversations to your account?
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={clearPendingFlag}
            disabled={isImporting}
            aria-label="Close import dialog"
            className="w-8 h-8 rounded-xl bg-[#192235] text-[#94A3B8] hover:text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-4 space-y-3">
          <p className="text-xs text-[#CBD5E1] leading-relaxed">
            Found {pendingConversations.length} guest conversation
            {pendingConversations.length > 1 ? 's' : ''} stored in this browser. Importing preserves
            message order and timestamps under your account.
          </p>

          <div className="rounded-2xl bg-[#192235] border border-white/10 p-3 space-y-2 max-h-36 overflow-y-auto">
            {pendingConversations.slice(0, 4).map((conv) => (
              <div key={conv.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-2 text-white font-medium truncate">
                  <MessageSquare className="w-3.5 h-3.5 text-[#FF8066] shrink-0" />
                  <span className="truncate">{conv.title}</span>
                </span>
                <span className="text-[11px] text-[#94A3B8] shrink-0">
                  {conv.messages.filter((m) => m.text.trim()).length} msgs
                </span>
              </div>
            ))}
            {pendingConversations.length > 4 && (
              <p className="text-[11px] text-[#94A3B8]">
                +{pendingConversations.length - 4} more conversation(s)
              </p>
            )}
          </div>

          {errorMessage && (
            <div className="rounded-xl bg-[#FF8066]/10 border border-[#FF8066]/40 px-3 py-2 text-xs text-[#FFB4A2]">
              {errorMessage}
            </div>
          )}
        </div>

        <div className="px-6 pb-5 pt-1 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={clearPendingFlag}
            disabled={isImporting}
            className="px-4 py-2.5 rounded-xl bg-[#192235] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#CBD5E1] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            Not now
          </button>
          <button
            type="button"
            onClick={() => void handleImport()}
            disabled={isImporting}
            className="px-4 py-2.5 rounded-xl bg-[#FF8066] hover:bg-[#FF6E50] text-[#0B1020] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            {isImporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                <span>Save Conversations</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
