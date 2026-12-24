import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  MessageSquare,
  Pin,
  Send,
  ThumbsUp,
  Wifi,
  WifiOff,
  Radio,
} from 'lucide-react';
import type { PresentQaQuestion } from '../lib/types';

interface PresentQaViewProps {
  docId: string;
  onNavigate?: (path: string) => void;
}

type PublicQuestion = Omit<PresentQaQuestion, 'voterIds'> & { votedByMe?: boolean };

function getOrCreateClientId(): string {
  const key = 'workdesk_qa_client_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]{6,48}$/.test(existing)) return existing;
    const next = `qa_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    localStorage.setItem(key, next);
    return next;
  } catch {
    return `qa_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export default function PresentQaView({ docId }: PresentQaViewProps) {
  const [title, setTitle] = useState('Live Q&A');
  const [qaOpen, setQaOpen] = useState(true);
  const [questions, setQuestions] = useState<PublicQuestion[]>([]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [author, setAuthor] = useState('');
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [votedIds, setVotedIds] = useState<Set<string>>(() => new Set());

  const clientIdRef = useRef<string>(getOrCreateClientId());

  const loadSnapshot = useCallback(async () => {
    try {
      const res = await fetch(`/api/present/${encodeURIComponent(docId)}/qa`, {
        headers: { 'X-Client-Id': clientIdRef.current },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || 'Could not load Q&A session.');
        setLoading(false);
        return;
      }
      const data = (await res.json()) as {
        title: string;
        qaOpen: boolean;
        focusedQuestionId: string | null;
        questions: PublicQuestion[];
      };
      setTitle(data.title || 'Live Q&A');
      setQaOpen(data.qaOpen);
      setFocusedId(data.focusedQuestionId);
      setQuestions(data.questions ?? []);
      setVotedIds(new Set((data.questions ?? []).filter((q) => q.votedByMe).map((q) => q.id)));
      setError(null);
    } catch {
      setError('Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }, [docId]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  // Live WebSocket updates with auto-reconnect
  useEffect(() => {
    let ws: WebSocket | null = null;
    let cancelled = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/present/${encodeURIComponent(docId)}`;
      try {
        ws = new WebSocket(url);
      } catch {
        setConnected(false);
        return;
      }
      ws.onopen = () => {
        if (!cancelled) setConnected(true);
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as {
            type?: string;
            qaOpen?: boolean;
            focusedQuestionId?: string | null;
            focusedQuestion?: PublicQuestion | null;
            questions?: PublicQuestion[];
          };
          if (msg.type === 'qa:updated' && Array.isArray(msg.questions)) {
            setQuestions(msg.questions);
            if (typeof msg.qaOpen === 'boolean') setQaOpen(msg.qaOpen);
            if (msg.focusedQuestionId !== undefined) setFocusedId(msg.focusedQuestionId);
          } else if (msg.type === 'qa:focus') {
            setFocusedId(msg.focusedQuestion?.id ?? null);
          }
        } catch {
          // ignore malformed event
        }
      };
      ws.onclose = () => {
        if (cancelled) return;
        setConnected(false);
        reconnectTimer = window.setTimeout(connect, 2500);
      };
      ws.onerror = () => {
        setConnected(false);
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [docId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/present/${encodeURIComponent(docId)}/qa`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': clientIdRef.current,
        },
        body: JSON.stringify({
          author: author.trim() || undefined,
          text: trimmed,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || 'Could not submit question.');
        return;
      }
      const data = (await res.json()) as { question: PublicQuestion };
      setText('');
      setVotedIds((prev) => new Set(prev).add(data.question.id));
      // Optimistically ensure it appears immediately before/alongside WS echo
      setQuestions((prev) =>
        prev.some((q) => q.id === data.question.id) ? prev : [data.question, ...prev],
      );
    } catch {
      setError('Failed to send question. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (qId: string) => {
    try {
      const res = await fetch(
        `/api/present/${encodeURIComponent(docId)}/qa/${encodeURIComponent(qId)}/vote`,
        {
          method: 'POST',
          headers: { 'X-Client-Id': clientIdRef.current },
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as { id: string; votes: number; votedByMe: boolean };
      setVotedIds((prev) => {
        const next = new Set(prev);
        if (data.votedByMe) next.add(data.id);
        else next.delete(data.id);
        return next;
      });
      setQuestions((prev) =>
        prev.map((q) => (q.id === data.id ? { ...q, votes: data.votes } : q)),
      );
    } catch {
      // ignore transient vote failure
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FA] text-[#1F1F1F] flex flex-col">
      <header className="bg-white border-b border-[#E1E3E1] sticky top-0 z-20">
        <div className="max-w-2xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[#C2591A]">
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Audience Q&A</span>
            </div>
            <h1 className="font-display text-base font-bold text-[#1F1F1F] truncate">{title}</h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium ${
                connected ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {connected ? 'Live' : 'Reconnecting'}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-5 space-y-5">
        {/* Submit question form */}
        <section className="bg-white rounded-2xl border border-[#E1E3E1] shadow-xs p-4 space-y-3">
          {!qaOpen ? (
            <div className="text-center py-4 text-sm text-[#5F6368]">
              Q&A is currently paused by the presenter. You can still browse and upvote questions below.
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              <div>
                <label htmlFor="qa-question-input" className="block text-xs font-semibold text-[#444746] mb-1">
                  Ask the speaker a question
                </label>
                <textarea
                  id="qa-question-input"
                  rows={3}
                  maxLength={500}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Type your question here…"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DADCE0] outline-none focus:border-[#C2591A] resize-none bg-[#FBFBFD]"
                />
                <div className="text-right text-[11px] text-[#5F6368] tabular-nums mt-0.5">
                  {text.length} / 500
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <input
                  type="text"
                  maxLength={60}
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Your name (optional)"
                  className="flex-1 px-3 py-2 text-xs rounded-full border border-[#DADCE0] outline-none focus:border-[#C2591A]"
                />
                <button
                  type="submit"
                  disabled={!text.trim() || submitting}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-full bg-[#C2591A] hover:bg-[#A14611] text-white text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Sending…' : 'Submit question'}</span>
                </button>
              </div>
            </form>
          )}
          {error && <p className="text-xs text-red-600 font-medium">{error}</p>}
        </section>

        {/* Questions list */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-semibold text-[#5F6368] uppercase tracking-wide">
              Questions ({questions.length})
            </h2>
            <span className="text-[11px] text-[#5F6368]">Sorted by votes</span>
          </div>

          {loading ? (
            <div className="bg-white rounded-2xl border border-[#E1E3E1] p-8 text-center text-xs text-[#5F6368]">
              Loading questions…
            </div>
          ) : questions.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E1E3E1] p-8 text-center text-xs text-[#5F6368]">
              No questions yet. Be the first to ask!
            </div>
          ) : (
            questions.map((q) => {
              const voted = votedIds.has(q.id);
              const isFocused = focusedId === q.id;
              return (
                <article
                  key={q.id}
                  className={`bg-white rounded-2xl border p-4 flex items-start gap-3 transition-colors ${
                    isFocused
                      ? 'border-[#C2591A] ring-2 ring-[#FEEFC3]'
                      : q.answered
                        ? 'border-[#E8EAED] opacity-70'
                        : 'border-[#E1E3E1]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleVote(q.id)}
                    aria-label={voted ? 'Remove upvote' : 'Upvote question'}
                    className={`shrink-0 w-12 py-2 rounded-xl border flex flex-col items-center gap-0.5 transition-colors cursor-pointer ${
                      voted
                        ? 'bg-[#FEEFC3] border-[#C2591A] text-[#8F3E0D]'
                        : 'bg-[#F8FAFD] border-[#DADCE0] text-[#444746] hover:border-[#C2591A]'
                    }`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span className="text-xs font-bold tabular-nums">{q.votes}</span>
                  </button>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5F6368]">
                      <span className="font-semibold text-[#1F1F1F]">{q.author}</span>
                      <span>·</span>
                      <span>{new Date(q.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      {isFocused && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#FEEFC3] text-[#8F3E0D] font-semibold text-[10px]">
                          <Radio className="w-2.5 h-2.5" /> On screen
                        </span>
                      )}
                      {q.pinned && !isFocused && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 font-medium text-[10px]">
                          <Pin className="w-2.5 h-2.5" /> Pinned
                        </span>
                      )}
                      {q.answered && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium text-[10px]">
                          <CheckCircle2 className="w-2.5 h-2.5" /> Answered
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[#1F1F1F] leading-relaxed whitespace-pre-wrap break-words">
                      {q.text}
                    </p>
                  </div>
                </article>
              );
            })
          )}
        </section>
      </main>
    </div>
  );
}
