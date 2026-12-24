import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X, CheckCircle2, RotateCcw, Send, MapPin } from 'lucide-react';
import type { CommentAnchor, CommentThread, DocRole, MentionCandidate, UserProfile } from '../lib/types';
import { formatRelativeTime } from './AppIcons';
import { getInitials } from '../lib/userProfile';
import { apiFetch } from '../lib/auth';
import { formatCommentAnchorBadge } from '../lib/crdt/commentAnchors';

interface CommentsPanelProps {
  threads: CommentThread[];
  role: DocRole;
  user: UserProfile;
  draftAnchor: string;
  draftAnchorRef?: string;
  draftAnchorObject?: CommentAnchor;
  onClose: () => void;
  onCreate: (
    body: string,
    anchorText: string,
    anchorRef?: string,
    anchor?: CommentAnchor,
    mentions?: string[],
  ) => Promise<void>;
  onReply: (threadId: string, body: string, mentions?: string[]) => Promise<void>;
  onToggleStatus: (threadId: string, next: 'open' | 'resolved') => Promise<void>;
  onJumpToAnchor?: (thread: CommentThread) => void;
}

interface ActiveMention {
  target: 'composer' | string; // 'composer' or threadId
  query: string;
  start: number;
  end: number;
}

function detectMentionTrigger(text: string, cursorPos: number): { query: string; start: number; end: number } | null {
  const before = text.slice(0, cursorPos);
  const match = /(?:^|\s)@([^\s@]{0,32})$/.exec(before);
  if (!match) return null;
  const query = match[1] ?? '';
  const start = before.length - query.length - 1;
  return { query, start, end: cursorPos };
}

function renderCommentText(body: string): ReactNode {
  const parts = body.split(/(@[A-Za-z0-9._+-]+(?:\s[A-Za-z0-9._+-]+)?)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('@') && part.length > 1) {
      return (
        <span
          key={idx}
          className="text-[#0B57D0] bg-[#EDF2FA] rounded px-1 font-medium"
        >
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function CommentsPanel({
  threads,
  role,
  draftAnchor,
  draftAnchorRef,
  draftAnchorObject,
  onClose,
  onCreate,
  onReply,
  onToggleStatus,
  onJumpToAnchor,
}: CommentsPanelProps) {
  const [filter, setFilter] = useState<'open' | 'resolved' | 'all'>('open');
  const [newBody, setNewBody] = useState('');
  const [composerMentions, setComposerMentions] = useState<string[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyMentions, setReplyMentions] = useState<Record<string, string[]>>({});
  const [submitting, setSubmitting] = useState(false);

  const [activeMention, setActiveMention] = useState<ActiveMention | null>(null);
  const [candidates, setCandidates] = useState<MentionCandidate[]>([]);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const canComment = role === 'owner' || role === 'editor' || role === 'commenter';
  const filtered = threads.filter((t) => (filter === 'all' ? true : t.status === filter));

  useEffect(() => {
    if (!activeMention) {
      setCandidates([]);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    let cancelled = false;
    debounceRef.current = setTimeout(() => {
      void (async () => {
        try {
          const res = await apiFetch(
            `/api/users/search?q=${encodeURIComponent(activeMention.query)}&limit=6`,
          );
          if (!res.ok || cancelled) return;
          const data = (await res.json()) as { users: MentionCandidate[] };
          if (!cancelled) {
            setCandidates(data.users ?? []);
            setHighlightIdx(0);
          }
        } catch {
          if (!cancelled) setCandidates([]);
        }
      })();
    }, 140);
    return () => {
      cancelled = true;
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [activeMention?.query, activeMention?.target]);

  const applyMention = (candidate: MentionCandidate) => {
    if (!activeMention) return;
    const token = `@${candidate.name} `;
    if (activeMention.target === 'composer') {
      const next =
        newBody.slice(0, activeMention.start) + token + newBody.slice(activeMention.end);
      setNewBody(next);
      setComposerMentions((prev) =>
        prev.includes(candidate.email) ? prev : [...prev, candidate.email],
      );
    } else {
      const tid = activeMention.target;
      const cur = replyDrafts[tid] ?? '';
      const next = cur.slice(0, activeMention.start) + token + cur.slice(activeMention.end);
      setReplyDrafts((prev) => ({ ...prev, [tid]: next }));
      setReplyMentions((prev) => {
        const list = prev[tid] ?? [];
        return {
          ...prev,
          [tid]: list.includes(candidate.email) ? list : [...list, candidate.email],
        };
      });
    }
    setActiveMention(null);
    setCandidates([]);
  };

  const handleMentionKeyDown = (e: React.KeyboardEvent, fallbackSubmit?: () => void): boolean => {
    if (!activeMention || candidates.length === 0) {
      if (e.key === 'Enter' && fallbackSubmit) {
        e.preventDefault();
        fallbackSubmit();
        return true;
      }
      return false;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => (i + 1) % candidates.length);
      return true;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => (i - 1 + candidates.length) % candidates.length);
      return true;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      const picked = candidates[highlightIdx] ?? candidates[0];
      if (picked) applyMention(picked);
      return true;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setActiveMention(null);
      setCandidates([]);
      return true;
    }
    return false;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBody.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onCreate(
        newBody.trim(),
        draftAnchor,
        draftAnchorRef,
        draftAnchorObject,
        composerMentions.length > 0 ? composerMentions : undefined,
      );
      setNewBody('');
      setComposerMentions([]);
      setActiveMention(null);
      window.dispatchEvent(new Event('workdesk:notifications-refresh'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (threadId: string) => {
    const body = (replyDrafts[threadId] ?? '').trim();
    if (!body) return;
    const mentions = replyMentions[threadId];
    await onReply(threadId, body, mentions && mentions.length > 0 ? mentions : undefined);
    setReplyDrafts((prev) => ({ ...prev, [threadId]: '' }));
    setReplyMentions((prev) => ({ ...prev, [threadId]: [] }));
    setActiveMention(null);
    window.dispatchEvent(new Event('workdesk:notifications-refresh'));
  };

  const renderMentionDropdown = (target: 'composer' | string) => {
    if (!activeMention || activeMention.target !== target || candidates.length === 0) return null;
    return (
      <div
        role="listbox"
        aria-label="Mention suggestions"
        data-testid="mention-autocomplete"
        className="mt-1 rounded-xl border border-[#DCE3ED] bg-white shadow-[0_8px_24px_rgba(15,23,42,0.14)] overflow-hidden z-30"
      >
        {candidates.map((c, idx) => (
          <button
            key={c.email}
            type="button"
            role="option"
            aria-selected={idx === highlightIdx}
            onMouseDown={(e) => {
              e.preventDefault();
              applyMention(c);
            }}
            className={`w-full px-2.5 py-2 flex items-center gap-2 text-left cursor-pointer ${
              idx === highlightIdx ? 'bg-[#EDF2FA]' : 'hover:bg-[#F6F8FB]'
            }`}
          >
            <span
              style={{ backgroundColor: c.color }}
              className="w-6 h-6 rounded-full text-white text-[10px] font-semibold flex items-center justify-center shrink-0"
            >
              {getInitials(c.name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium text-[#1F1F1F] truncate">{c.name}</span>
              <span className="block text-[10px] text-[#5F6368] truncate">{c.email}</span>
            </span>
          </button>
        ))}
      </div>
    );
  };

  return (
    <aside
      aria-label="Comments"
      className="no-print w-full sm:w-[330px] shrink-0 bg-white border-l border-slate-200 flex flex-col h-full z-20"
    >
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
        <h2 className="font-display text-sm font-semibold text-slate-900">Comments</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close comments"
          className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Filter tabs */}
      <div className="px-4 py-2 border-b border-slate-100 flex items-center gap-1">
        {(['open', 'resolved', 'all'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
              filter === tab
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* New comment composer */}
      {canComment && (
        <form onSubmit={handleCreate} className="p-3 border-b border-slate-200 bg-slate-50/70">
          {(draftAnchor || draftAnchorRef || draftAnchorObject) && (
            <p className="text-[11px] text-slate-500 mb-1.5 truncate">
              Anchored to:{' '}
              <span className="font-medium text-slate-700">
                {formatCommentAnchorBadge(draftAnchorObject, draftAnchorRef)
                  ? `${formatCommentAnchorBadge(draftAnchorObject, draftAnchorRef)} — `
                  : ''}
                {draftAnchor}
              </span>
            </p>
          )}
          <textarea
            rows={2}
            value={newBody}
            onChange={(e) => {
              const val = e.target.value;
              setNewBody(val);
              const trigger = detectMentionTrigger(val, e.target.selectionStart ?? val.length);
              setActiveMention(trigger ? { target: 'composer', ...trigger } : null);
            }}
            onKeyDown={(e) => handleMentionKeyDown(e)}
            placeholder="Add a comment or @mention..."
            aria-label="New comment text"
            className="w-full text-[13px] px-2.5 py-2 border border-slate-200 rounded-md bg-white focus:border-blue-500 focus:outline-none resize-none"
          />
          {renderMentionDropdown('composer')}
          <div className="flex items-center justify-between mt-2">
            <span className="text-[10px] text-slate-400">Type @ to mention someone</span>
            <button
              type="submit"
              disabled={!newBody.trim() || submitting}
              className="px-3 py-1 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              Comment
            </button>
          </div>
        </form>
      )}

      {/* Thread list */}
      <div className="flex-1 overflow-y-auto thin-scrollbar divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No {filter === 'all' ? '' : filter} comment threads yet.
          </div>
        ) : (
          filtered.map((thread) => {
            const badge = formatCommentAnchorBadge(thread.anchor, thread.anchorRef);
            const jumpable = Boolean(onJumpToAnchor && (thread.anchor || thread.anchorRef));
            return (
              <div key={thread.id} className="p-3.5 space-y-2.5">
                {(thread.anchorText || badge) && (
                  <button
                    type="button"
                    disabled={!jumpable}
                    onClick={() => jumpable && onJumpToAnchor?.(thread)}
                    title={jumpable ? 'Jump to anchored location' : undefined}
                    className={`w-full text-left text-[11px] text-slate-600 italic bg-slate-50 px-2 py-1 rounded border border-slate-100 flex items-center gap-1.5 ${
                      jumpable ? 'hover:bg-[#EDF2FA] hover:border-[#D3E3FD] cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    {jumpable && <MapPin className="w-3 h-3 text-[#0B57D0] shrink-0" />}
                    <span className="truncate">
                      {badge ? `${badge}: ` : ''}
                      {thread.anchorText ? `“${thread.anchorText}”` : ''}
                    </span>
                  </button>
                )}

                <div className="space-y-2">
                  {thread.comments.map((c, idx) => (
                    <div key={c.id} className="flex items-start gap-2">
                      <div
                        style={{ backgroundColor: c.authorColor || '#1A73E8' }}
                        className="w-6 h-6 rounded-full text-white text-[10px] font-semibold flex items-center justify-center shrink-0 mt-0.5"
                      >
                        {getInitials(c.authorName)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {c.authorName}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[11px] text-slate-400">
                              {formatRelativeTime(c.ts)}
                            </span>
                            {idx === 0 && canComment && (
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleStatus(
                                    thread.id,
                                    thread.status === 'open' ? 'resolved' : 'open',
                                  )
                                }
                                title={thread.status === 'open' ? 'Resolve thread' : 'Reopen thread'}
                                aria-label={thread.status === 'open' ? 'Resolve thread' : 'Reopen thread'}
                                className="p-0.5 text-slate-400 hover:text-emerald-600 transition-colors cursor-pointer"
                              >
                                {thread.status === 'open' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <RotateCcw className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-[13px] text-slate-700 leading-snug mt-0.5 whitespace-pre-wrap break-words">
                          {renderCommentText(c.body)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {canComment && (
                  <div className="pl-8">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={replyDrafts[thread.id] ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setReplyDrafts((prev) => ({ ...prev, [thread.id]: val }));
                          const trigger = detectMentionTrigger(
                            val,
                            e.target.selectionStart ?? val.length,
                          );
                          setActiveMention(trigger ? { target: thread.id, ...trigger } : null);
                        }}
                        onKeyDown={(e) =>
                          handleMentionKeyDown(e, () => void handleReply(thread.id))
                        }
                        placeholder="Reply or @mention..."
                        aria-label="Reply to comment thread"
                        className="flex-1 text-xs px-2 py-1.5 border border-slate-200 rounded bg-white focus:border-blue-500 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleReply(thread.id)}
                        aria-label="Send reply"
                        className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {renderMentionDropdown(thread.id)}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
