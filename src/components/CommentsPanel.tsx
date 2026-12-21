import { useState } from 'react';
import { X, CheckCircle2, RotateCcw, Send } from 'lucide-react';
import type { CommentThread, DocRole, UserProfile } from '../lib/types';
import { formatRelativeTime } from './AppIcons';
import { getInitials } from '../lib/userProfile';

interface CommentsPanelProps {
  threads: CommentThread[];
  role: DocRole;
  user: UserProfile;
  draftAnchor: string;
  draftAnchorRef?: string;
  onClose: () => void;
  onCreate: (body: string, anchorText: string, anchorRef?: string) => Promise<void>;
  onReply: (threadId: string, body: string) => Promise<void>;
  onToggleStatus: (threadId: string, next: 'open' | 'resolved') => Promise<void>;
}

export function CommentsPanel({
  threads,
  role,
  draftAnchor,
  draftAnchorRef,
  onClose,
  onCreate,
  onReply,
  onToggleStatus,
}: CommentsPanelProps) {
  const [filter, setFilter] = useState<'open' | 'resolved' | 'all'>('open');
  const [newBody, setNewBody] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const canComment = role === 'owner' || role === 'editor' || role === 'commenter';

  const filtered = threads.filter((t) => (filter === 'all' ? true : t.status === filter));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBody.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onCreate(newBody.trim(), draftAnchor, draftAnchorRef);
      setNewBody('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (threadId: string) => {
    const body = (replyDrafts[threadId] ?? '').trim();
    if (!body) return;
    await onReply(threadId, body);
    setReplyDrafts((prev) => ({ ...prev, [threadId]: '' }));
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
          className="p-1 rounded hover:bg-slate-100 text-slate-500"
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
            className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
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
          {(draftAnchor || draftAnchorRef) && (
            <p className="text-[11px] text-slate-500 mb-1.5 truncate">
              Anchored to: <span className="font-medium text-slate-700">{draftAnchorRef ? `${draftAnchorRef} — ` : ''}{draftAnchor}</span>
            </p>
          )}
          <textarea
            rows={2}
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            placeholder="Add a comment or @mention..."
            aria-label="New comment text"
            className="w-full text-[13px] px-2.5 py-2 border border-slate-200 rounded-md bg-white focus:border-blue-500 focus:outline-none resize-none"
          />
          <div className="flex justify-end mt-2">
            <button
              type="submit"
              disabled={!newBody.trim() || submitting}
              className="px-3 py-1 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40"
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
          filtered.map((thread) => (
            <div key={thread.id} className="p-3.5 space-y-2.5">
              {(thread.anchorText || thread.anchorRef) && (
                <div className="text-[11px] text-slate-500 italic bg-slate-50 px-2 py-1 rounded border border-slate-100 truncate">
                  {thread.anchorRef ? `${thread.anchorRef}: ` : ''}“{thread.anchorText}”
                </div>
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
                        <span className="text-xs font-semibold text-slate-900 truncate">{c.authorName}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[11px] text-slate-400">{formatRelativeTime(c.ts)}</span>
                          {idx === 0 && canComment && (
                            <button
                              type="button"
                              onClick={() => onToggleStatus(thread.id, thread.status === 'open' ? 'resolved' : 'open')}
                              title={thread.status === 'open' ? 'Resolve thread' : 'Reopen thread'}
                              aria-label={thread.status === 'open' ? 'Resolve thread' : 'Reopen thread'}
                              className="p-0.5 text-slate-400 hover:text-emerald-600 transition-colors"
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
                        {c.body}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {canComment && (
                <div className="flex items-center gap-1.5 pl-8">
                  <input
                    type="text"
                    value={replyDrafts[thread.id] ?? ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [thread.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleReply(thread.id);
                    }}
                    placeholder="Reply..."
                    aria-label="Reply to comment thread"
                    className="flex-1 text-xs px-2 py-1.5 border border-slate-200 rounded bg-white focus:border-blue-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleReply(thread.id)}
                    aria-label="Send reply"
                    className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
