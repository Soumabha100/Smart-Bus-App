import { type FC, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  Info,
  MapPin,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import type { BusRecommendation, SearchPrefill } from '../../api/aiApi';

interface AiMessageContentProps {
  text: string;
  recommendations?: BusRecommendation[];
  informationSource?: string;
  verificationNote?: string;
  lastUpdated?: string;
  searchPrefill?: SearchPrefill | null;
  followUpSuggestions?: string[];
  compact?: boolean;
  theme?: 'light' | 'dark';
  onSelectSuggestion?: (prompt: string) => void;
  onApplyPrefill?: (prefill: SearchPrefill) => void;
}

function renderInlineBold(line: string, isDark: boolean): ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className={isDark ? 'font-bold text-white' : 'font-bold text-ink-strong'}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function buildResultsUrl(prefill: SearchPrefill): string {
  const params = new URLSearchParams();
  if (prefill.from) params.set('from', prefill.from);
  if (prefill.to) params.set('to', prefill.to);
  if (prefill.date) params.set('date', prefill.date);
  if (prefill.maxPrice) params.set('maxPrice', String(prefill.maxPrice));
  return `/results?${params.toString()}`;
}

export const AiMessageContent: FC<AiMessageContentProps> = ({
  text,
  recommendations = [],
  informationSource,
  verificationNote,
  lastUpdated,
  searchPrefill,
  followUpSuggestions = [],
  compact = false,
  theme = 'light',
  onSelectSuggestion,
  onApplyPrefill,
}) => {
  const lines = text.split('\n');
  const isDark = theme === 'dark';

  return (
    <div className="space-y-3">
      {/* Conversational Text */}
      <div className={`space-y-1.5 leading-relaxed ${isDark ? 'text-[#E2E8F0]' : ''}`}>
        {lines.map((line, i) => {
          const trimmed = line.trim();
          if (!trimmed) return <div key={i} className="h-1" />;
          if (trimmed.startsWith('•') || trimmed.startsWith('- ')) {
            const content = trimmed.replace(/^[•-]\s*/, '');
            return (
              <div key={i} className="flex items-start gap-2 pl-1">
                <span
                  className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${
                    isDark ? 'bg-[#FF8066]' : 'bg-accent-bright'
                  }`}
                />
                <span>{renderInlineBold(content, isDark)}</span>
              </div>
            );
          }
          return <p key={i}>{renderInlineBold(trimmed, isDark)}</p>;
        })}
      </div>

      {/* Verified Bus Recommendations Table (Desktop) & Cards (Mobile / Compact) */}
      {recommendations.length > 0 && (
        <div className="space-y-2.5 pt-1">
          {!compact && (
            <div
              className={`hidden md:block overflow-x-auto rounded-2xl border ${
                isDark
                  ? 'border-white/10 bg-[#111827]'
                  : 'border-[#EAE8E4] bg-[#FBF9F5]'
              }`}
            >
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr
                    className={`text-[11px] uppercase tracking-wider ${
                      isDark
                        ? 'bg-[#0B1020] text-[#94A3B8] border-b border-white/10'
                        : 'bg-[#0B2341] text-white'
                    }`}
                  >
                    <th className="py-2.5 px-3 font-bold">Bus Operator</th>
                    <th className="py-2.5 px-3 font-bold">Departure</th>
                    <th className="py-2.5 px-3 font-bold">Arrival</th>
                    <th className="py-2.5 px-3 font-bold">Boarding Point</th>
                    <th className="py-2.5 px-3 font-bold">Dropping Point</th>
                    <th className="py-2.5 px-3 font-bold">Fare</th>
                    <th className="py-2.5 px-3 font-bold">Duration</th>
                    <th className="py-2.5 px-3 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-white/10' : 'divide-[#EAE8E4]'}`}>
                  {recommendations.map((rec) => (
                    <tr
                      key={rec.routeId}
                      className={`transition-colors ${
                        isDark ? 'hover:bg-[#192235]' : 'hover:bg-[#FFF8F1]'
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <div className={`font-bold ${isDark ? 'text-white' : 'text-ink-strong'}`}>
                          {rec.operatorName}
                        </div>
                        <div
                          className={`text-[11px] flex items-center gap-1.5 mt-0.5 ${
                            isDark ? 'text-[#94A3B8]' : 'text-ink-muted'
                          }`}
                        >
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              rec.serviceType === 'Government'
                                ? isDark
                                  ? 'bg-[#19C6B5]/15 text-[#19C6B5]'
                                  : 'bg-[#E3F6EC] text-[#00522C]'
                                : isDark
                                  ? 'bg-[#FF8066]/15 text-[#FF8066]'
                                  : 'bg-[#FFF4E5] text-[#A04100]'
                            }`}
                          >
                            {rec.serviceType}
                          </span>
                          <span>{rec.coachType}</span>
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                          isDark ? 'text-[#F8FAFC]' : 'text-ink-strong'
                        }`}
                      >
                        {rec.departure}
                        {rec.lastDeparture && rec.lastDeparture !== rec.departure && (
                          <div
                            className={`text-[10px] font-normal ${
                              isDark ? 'text-[#94A3B8]' : 'text-ink-muted'
                            }`}
                          >
                            Last: {rec.lastDeparture}
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                          isDark ? 'text-[#F8FAFC]' : 'text-ink-strong'
                        }`}
                      >
                        {rec.arrival}
                      </td>
                      <td
                        className={`py-2.5 px-3 max-w-[150px] ${
                          isDark ? 'text-[#CBD5E1]' : 'text-ink-muted'
                        }`}
                      >
                        {rec.boardingPoint}
                      </td>
                      <td
                        className={`py-2.5 px-3 max-w-[150px] ${
                          isDark ? 'text-[#CBD5E1]' : 'text-ink-muted'
                        }`}
                      >
                        {rec.droppingPoint}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-extrabold whitespace-nowrap ${
                          isDark ? 'text-[#FF8066]' : 'text-[#A04100]'
                        }`}
                      >
                        {rec.fareInr !== null ? `₹${rec.fareInr}` : 'Unlisted'}
                      </td>
                      <td
                        className={`py-2.5 px-3 whitespace-nowrap ${
                          isDark ? 'text-[#E2E8F0]' : 'text-ink-strong'
                        }`}
                      >
                        {rec.duration}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <Link
                          to={`/routes?routeId=${encodeURIComponent(rec.routeId)}`}
                          className={`inline-flex items-center gap-1 text-[11px] font-bold transition-colors ${
                            isDark
                              ? 'text-[#19C6B5] hover:text-[#FF8066]'
                              : 'text-[#0B2341] hover:text-[#FC7728]'
                          }`}
                        >
                          Details <ArrowRight className="w-3 h-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Mobile & Compact Drawer Card Stack */}
          <div className={compact ? 'space-y-2' : 'md:hidden space-y-2'}>
            {recommendations.slice(0, compact ? 4 : recommendations.length).map((rec) => (
              <div
                key={rec.routeId}
                className={`rounded-2xl border p-3 text-xs space-y-1.5 ${
                  isDark
                    ? 'border-white/10 bg-[#111827]'
                    : 'border-[#EAE8E4] bg-[#FBF9F5]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className={`font-bold ${isDark ? 'text-white' : 'text-ink-strong'}`}>
                      {rec.operatorName}
                    </p>
                    <p className={`text-[11px] ${isDark ? 'text-[#94A3B8]' : 'text-ink-muted'}`}>
                      {rec.serviceType} · {rec.coachType}
                    </p>
                  </div>
                  <span
                    className={`font-extrabold text-sm shrink-0 ${
                      isDark ? 'text-[#FF8066]' : 'text-[#A04100]'
                    }`}
                  >
                    {rec.fareInr !== null ? `₹${rec.fareInr}` : 'Unlisted'}
                  </span>
                </div>

                <div
                  className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] ${
                    isDark ? 'text-[#E2E8F0]' : 'text-ink-strong'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <Clock className={`w-3 h-3 ${isDark ? 'text-[#19C6B5]' : 'text-accent'}`} />
                    {rec.departure} → {rec.arrival} ({rec.duration})
                  </span>
                  {rec.lastDeparture && rec.lastDeparture !== rec.departure && (
                    <span className={isDark ? 'text-[#94A3B8]' : 'text-ink-muted'}>
                      Last: {rec.lastDeparture}
                    </span>
                  )}
                </div>

                <div
                  className={`text-[11px] flex items-start gap-1 ${
                    isDark ? 'text-[#CBD5E1]' : 'text-ink-muted'
                  }`}
                >
                  <MapPin
                    className={`w-3 h-3 shrink-0 mt-0.5 ${isDark ? 'text-[#FF8066]' : 'text-accent'}`}
                  />
                  <span>
                    {rec.boardingPoint} → {rec.droppingPoint}
                  </span>
                </div>

                <div
                  className={`pt-1 flex items-center justify-between text-[10px] border-t ${
                    isDark
                      ? 'text-[#94A3B8] border-white/10'
                      : 'text-ink-muted border-[#EAE8E4]'
                  }`}
                >
                  <span>{rec.source}</span>
                  <Link
                    to={`/routes?routeId=${encodeURIComponent(rec.routeId)}`}
                    className={`font-bold inline-flex items-center gap-0.5 ${
                      isDark
                        ? 'text-[#19C6B5] hover:text-[#FF8066]'
                        : 'text-[#0B2341] hover:text-[#FC7728]'
                    }`}
                  >
                    Stops <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search / Booking Handoff Action */}
      {searchPrefill && searchPrefill.from && searchPrefill.to && (
        <div className="pt-1 flex flex-wrap items-center gap-2">
          <Link
            to={buildResultsUrl(searchPrefill)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold text-xs shadow-xs transition-colors ${
              isDark
                ? 'bg-[#FF8066] hover:bg-[#FF6E50] text-[#0B1020]'
                : 'bg-[#FC7728] hover:bg-[#E0651D] text-white'
            }`}
          >
            <Ticket className="w-3.5 h-3.5" />
            <span>
              View buses &amp; seats ({searchPrefill.from} → {searchPrefill.to})
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          {onApplyPrefill && (
            <button
              type="button"
              onClick={() => onApplyPrefill(searchPrefill)}
              className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border font-bold text-xs transition-colors cursor-pointer ${
                isDark
                  ? 'border-[#19C6B5]/40 bg-[#0B1020] hover:bg-[#19C6B5]/15 text-[#19C6B5]'
                  : 'border-[#EAE8E4] bg-[#F5F3EF] hover:bg-[#EAE8E4] text-ink-strong'
              }`}
            >
              Fill search card
            </button>
          )}
        </div>
      )}

      {/* Source, Verification & Timestamp Metadata */}
      {(informationSource || lastUpdated || verificationNote) && (
        <div
          className={`rounded-xl border px-3 py-2 text-[11px] space-y-1 ${
            isDark
              ? 'bg-[#0B1020]/70 border-white/10 text-[#94A3B8]'
              : 'bg-[#F5F3EF] border-[#EAE8E4] text-ink-muted'
          }`}
        >
          {verificationNote && (
            <div className="flex items-start gap-1.5">
              <Info
                className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                  isDark ? 'text-[#FF8066]' : 'text-accent'
                }`}
              />
              <span>{verificationNote}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[10px]">
            {informationSource && (
              <span className="inline-flex items-center gap-1 font-medium">
                <ShieldCheck
                  className={`w-3 h-3 ${isDark ? 'text-[#19C6B5]' : 'text-emerald-700'}`}
                />
                Source: {informationSource}
              </span>
            )}
            {lastUpdated && <span>Last Updated: {lastUpdated}</span>}
          </div>
        </div>
      )}

      {/* Follow-up Suggestion Chips */}
      {followUpSuggestions.length > 0 && onSelectSuggestion && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {followUpSuggestions.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelectSuggestion(prompt)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer text-left border ${
                isDark
                  ? 'bg-[#0B1020] hover:bg-[#19C6B5]/15 text-[#E2E8F0] hover:text-[#19C6B5] border-white/15 hover:border-[#19C6B5]/40'
                  : 'bg-[#FFF8F1] hover:bg-[#0B2341] text-[#0B2341] hover:text-white border-[#FC7728]/35'
              }`}
            >
              {prompt}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
