import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  X,
  Pause,
  Play,
  RotateCcw,
  CircleDot,
  Maximize2,
  Minimize2,
  MessageSquare,
  FileText,
  Monitor,
  Cast,
  Copy,
  Check,
  Pin,
  Trash2,
  Radio,
  ThumbsUp,
  SkipForward,
  Minus,
  Plus,
} from 'lucide-react';
import { useDocSession } from '../hooks/useDocSession';
import { apiFetch } from '../lib/auth';
import { SlideSurface } from './SlidesEditor';
import { SLIDE_HEIGHT, SLIDE_WIDTH, getThemeById } from '../lib/slides/themes';
import { normalizeThemeBundle } from '../lib/slides/themeCascade';
import { buildAnimationSteps, getTransitionCssClass } from '../lib/slides/animations';
import type { PresentQaQuestion, SlidePage, SlideThemeBundle } from '../lib/types';

interface PresentModeProps {
  docId: string;
  presenterView?: boolean;
  onNavigate: (path: string) => void;
}

type BlackoutMode = 'none' | 'black' | 'white';
type LaserPoint = { x: number; y: number; ts: number };
type PublicQaQuestion = Omit<PresentQaQuestion, 'voterIds'>;

const LASER_TRAIL_MS = 650;

function readUrlSessionId(): string | undefined {
  try {
    const val = new URLSearchParams(window.location.search).get('session')?.trim() ?? '';
    return /^[a-zA-Z0-9_-]{1,48}$/.test(val) ? val : undefined;
  } catch {
    return undefined;
  }
}

export default function PresentMode({ docId, presenterView = false, onNavigate }: PresentModeProps) {
  const state = useDocSession(docId);
  const [slides, setSlides] = useState<SlidePage[]>([]);
  const [themeId, setThemeId] = useState('editorial-light');
  const [themeBundle, setThemeBundle] = useState<SlideThemeBundle>(() =>
    normalizeThemeBundle(null, 'editorial-light'),
  );
  const [index, setIndex] = useState(0);
  const [animStep, setAnimStep] = useState(0);
  const [animateStep, setAnimateStep] = useState(false);
  const [transitionKey, setTransitionKey] = useState(0);
  const [blackout, setBlackout] = useState<BlackoutMode>('none');
  const [laser, setLaser] = useState(false);
  const [laserTrail, setLaserTrail] = useState<LaserPoint[]>([]);
  const [scale, setScale] = useState(1);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Jump-to-slide (N + digits + Enter)
  const [jumpActive, setJumpActive] = useState(false);
  const [jumpBuffer, setJumpBuffer] = useState('');

  // Presenter Console state
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(true);
  const [notesFontSize, setNotesFontSize] = useState(16);
  const [sideTab, setSideTab] = useState<'notes' | 'qa'>('notes');
  const [sessionId, setSessionId] = useState<string | undefined>(() => readUrlSessionId());
  const [copiedKey, setCopiedKey] = useState<'cast' | 'qa' | null>(null);

  // Audience Q&A state
  const [qaOpen, setQaOpen] = useState(true);
  const [qaQuestions, setQaQuestions] = useState<PublicQaQuestion[]>([]);
  const [focusedQuestion, setFocusedQuestion] = useState<PublicQaQuestion | null>(null);

  const channelRef = useRef<BroadcastChannel | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const hideBarTimerRef = useRef<number | null>(null);
  const laserRafRef = useRef<number | null>(null);
  const lastRemoteLaserRef = useRef<number>(0);

  // Load deck slides & theme bundle from Yjs doc
  useEffect(() => {
    if (!state.session) return;
    const ydoc = state.session.doc;
    const sync = () => {
      setSlides(ydoc.getArray<SlidePage>('slides').toArray());
      const metaMap = ydoc.getMap<unknown>('meta');
      const tid = metaMap.get('themeId');
      const resolvedTid = typeof tid === 'string' ? tid : 'editorial-light';
      if (typeof tid === 'string') setThemeId(tid);
      setThemeBundle(normalizeThemeBundle(metaMap.get('themeBundle'), resolvedTid));
    };
    const arr = ydoc.getArray<SlidePage>('slides');
    const metaMap = ydoc.getMap<unknown>('meta');
    arr.observe(sync);
    metaMap.observe(sync);
    sync();
    return () => {
      arr.unobserve(sync);
      metaMap.unobserve(sync);
    };
  }, [state.session]);

  const playableSlides = useMemo(() => {
    if (presenterView) return slides;
    const unskipped = slides.filter((s) => !s.skipped);
    return unskipped.length > 0 ? unskipped : slides;
  }, [slides, presenterView]);

  const activeCount = playableSlides.length;
  const clampedIndex = Math.min(index, Math.max(0, activeCount - 1));
  const current = playableSlides[clampedIndex];
  const next = playableSlides[clampedIndex + 1];

  const currentAnimPlan = useMemo(
    () => (current ? buildAnimationSteps(current.animations, current.elements) : { steps: [], totalClickSteps: 0 }),
    [current],
  );

  // Load initial Q&A state from server
  const fetchQaSnapshot = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/present/${encodeURIComponent(docId)}/qa`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        qaOpen: boolean;
        activeSessionId: string | null;
        focusedQuestion: PublicQaQuestion | null;
        questions: PublicQaQuestion[];
      };
      setQaOpen(data.qaOpen);
      setQaQuestions(data.questions ?? []);
      setFocusedQuestion(data.focusedQuestion ?? null);
      if (!sessionId && data.activeSessionId) {
        setSessionId(data.activeSessionId);
      }
    } catch {
      // ignore offline
    }
  }, [docId, sessionId]);

  useEffect(() => {
    void fetchQaSnapshot();
  }, [fetchQaSnapshot]);

  // Apply remote state helper (avoid re-broadcast loops)
  const applyRemoteState = useCallback(
    (payload: {
      index?: number;
      animStep?: number;
      blackout?: BlackoutMode;
      laser?: { active: boolean; x?: number; y?: number };
    }) => {
      if (typeof payload.index === 'number') {
        setIndex((prev) => {
          const nextIdx = Math.max(0, Math.min(Math.max(0, activeCount - 1), payload.index!));
          if (nextIdx !== prev) setTransitionKey((k) => k + 1);
          return nextIdx;
        });
      }
      if (typeof payload.animStep === 'number') {
        setAnimStep(payload.animStep);
        setAnimateStep(true);
      }
      if (payload.blackout === 'none' || payload.blackout === 'black' || payload.blackout === 'white') {
        setBlackout(payload.blackout);
      }
      if (payload.laser && !presenterView && payload.laser.active && typeof payload.laser.x === 'number' && typeof payload.laser.y === 'number') {
        const now = Date.now();
        setLaserTrail((prev) => [
          ...prev.filter((p) => now - p.ts < LASER_TRAIL_MS),
          { x: payload.laser!.x! * window.innerWidth, y: payload.laser!.y! * window.innerHeight, ts: now },
        ]);
      }
    },
    [activeCount, presenterView],
  );

  // BroadcastChannel sync (instant local dual-screen)
  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(`workdesk_present_${docId}`);
      ch.onmessage = (e) => {
        if (e.data && typeof e.data === 'object') {
          applyRemoteState(e.data);
        }
      };
      channelRef.current = ch;
    } catch {
      channelRef.current = null;
    }
    return () => {
      ch?.close();
      channelRef.current = null;
    };
  }, [docId, applyRemoteState]);

  // WebSocket relay sync (optional remote casting + live Q&A updates)
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = sessionId ? `?session=${encodeURIComponent(sessionId)}` : '';
      let ws: WebSocket;
      try {
        ws = new WebSocket(`${proto}//${window.location.host}/ws/present/${encodeURIComponent(docId)}${qs}`);
      } catch {
        return;
      }
      wsRef.current = ws;
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as {
            type?: string;
            index?: number;
            animStep?: number;
            blackout?: BlackoutMode;
            laser?: { active: boolean; x?: number; y?: number };
            qaOpen?: boolean;
            questions?: PublicQaQuestion[];
            focusedQuestion?: PublicQaQuestion | null;
          };
          if (msg.type === 'present:state') {
            applyRemoteState(msg);
          } else if (msg.type === 'qa:updated' && Array.isArray(msg.questions)) {
            setQaQuestions(msg.questions);
            if (typeof msg.qaOpen === 'boolean') setQaOpen(msg.qaOpen);
          } else if (msg.type === 'qa:focus') {
            setFocusedQuestion(msg.focusedQuestion ?? null);
          }
        } catch {
          // ignore malformed frames
        }
      };
      ws.onclose = () => {
        if (cancelled) return;
        wsRef.current = null;
        reconnectTimer = window.setTimeout(connect, 2500);
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [docId, sessionId, applyRemoteState]);

  const broadcastState = useCallback(
    (patch: {
      index: number;
      animStep: number;
      blackout: BlackoutMode;
      laser?: { active: boolean; x?: number; y?: number };
    }) => {
      try {
        channelRef.current?.postMessage(patch);
      } catch {
        // ignore BroadcastChannel error
      }
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'present:state', sessionId, ...patch }));
      }
    },
    [sessionId],
  );

  const goToSlide = useCallback(
    (targetIdx: number, stepOverride?: number) => {
      const clamped = Math.max(0, Math.min(Math.max(0, activeCount - 1), targetIdx));
      const targetSlide = playableSlides[clamped];
      const targetPlan = targetSlide
        ? buildAnimationSteps(targetSlide.animations, targetSlide.elements)
        : { steps: [], totalClickSteps: 0 };
      const nextStep =
        stepOverride !== undefined
          ? Math.max(0, Math.min(targetPlan.totalClickSteps, stepOverride))
          : 0;
      const changedSlide = clamped !== clampedIndex;
      setIndex(clamped);
      setAnimStep(nextStep);
      setAnimateStep(nextStep > 0 || changedSlide);
      if (changedSlide) {
        setTransitionKey((k) => k + 1);
      }
      broadcastState({ index: clamped, animStep: nextStep, blackout });
    },
    [activeCount, playableSlides, clampedIndex, blackout, broadcastState],
  );

  const stepForward = useCallback(() => {
    if (blackout !== 'none') {
      setBlackout('none');
      broadcastState({ index: clampedIndex, animStep, blackout: 'none' });
      return;
    }
    if (animStep < currentAnimPlan.totalClickSteps) {
      const nextStep = animStep + 1;
      setAnimStep(nextStep);
      setAnimateStep(true);
      broadcastState({ index: clampedIndex, animStep: nextStep, blackout });
      return;
    }
    if (clampedIndex < activeCount - 1) {
      goToSlide(clampedIndex + 1, 0);
    }
  }, [blackout, animStep, currentAnimPlan.totalClickSteps, clampedIndex, activeCount, broadcastState, goToSlide]);

  const stepBackward = useCallback(() => {
    if (blackout !== 'none') {
      setBlackout('none');
      broadcastState({ index: clampedIndex, animStep, blackout: 'none' });
      return;
    }
    if (animStep > 0) {
      const prevStep = animStep - 1;
      setAnimStep(prevStep);
      setAnimateStep(false);
      broadcastState({ index: clampedIndex, animStep: prevStep, blackout });
      return;
    }
    if (clampedIndex > 0) {
      const prevSlide = playableSlides[clampedIndex - 1];
      const prevPlan = prevSlide ? buildAnimationSteps(prevSlide.animations, prevSlide.elements) : { totalClickSteps: 0 };
      goToSlide(clampedIndex - 1, prevPlan.totalClickSteps);
    }
  }, [blackout, animStep, clampedIndex, playableSlides, broadcastState, goToSlide]);

  const toggleBlackout = useCallback(
    (mode: 'black' | 'white') => {
      const nextMode: BlackoutMode = blackout === mode ? 'none' : mode;
      setBlackout(nextMode);
      broadcastState({ index: clampedIndex, animStep, blackout: nextMode });
    },
    [blackout, clampedIndex, animStep, broadcastState],
  );

  // Fade laser trail smoothly over time
  useEffect(() => {
    if (laserTrail.length === 0) return;
    const tick = () => {
      const now = Date.now();
      setLaserTrail((prev) => {
        const nextTrail = prev.filter((p) => now - p.ts < LASER_TRAIL_MS);
        return nextTrail.length === prev.length ? prev : nextTrail;
      });
      laserRafRef.current = window.requestAnimationFrame(tick);
    };
    laserRafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (laserRafRef.current !== null) window.cancelAnimationFrame(laserRafRef.current);
    };
  }, [laserTrail.length > 0]);

  // Auto-hide bottom-left hover bar when idle in slideshow mode
  const pokeControls = useCallback(() => {
    if (presenterView) return;
    setControlsVisible(true);
    if (hideBarTimerRef.current !== null) window.clearTimeout(hideBarTimerRef.current);
    hideBarTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 2600);
  }, [presenterView]);

  useEffect(() => {
    if (presenterView) return;
    pokeControls();
    return () => {
      if (hideBarTimerRef.current !== null) window.clearTimeout(hideBarTimerRef.current);
    };
  }, [presenterView, pokeControls]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      if (jumpActive) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setJumpActive(false);
          setJumpBuffer('');
          return;
        }
        if (e.key === 'Backspace') {
          e.preventDefault();
          setJumpBuffer((b) => b.slice(0, -1));
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const num = Number.parseInt(jumpBuffer, 10);
          if (Number.isFinite(num) && num >= 1 && num <= activeCount) {
            goToSlide(num - 1, 0);
          }
          setJumpActive(false);
          setJumpBuffer('');
          return;
        }
        if (/^[0-9]$/.test(e.key) && jumpBuffer.length < 4) {
          e.preventDefault();
          setJumpBuffer((b) => b + e.key);
          return;
        }
        return;
      }

      const lower = e.key.toLowerCase();
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        stepForward();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        stepBackward();
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToSlide(0, 0);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToSlide(activeCount - 1, 0);
      } else if (lower === 'b') {
        toggleBlackout('black');
      } else if (lower === 'w') {
        toggleBlackout('white');
      } else if (lower === 'l') {
        setLaser((v) => !v);
      } else if (lower === 'n') {
        e.preventDefault();
        setJumpActive(true);
        setJumpBuffer('');
      } else if (e.key === 'Escape') {
        onNavigate(`/slides/${docId}`);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [jumpActive, jumpBuffer, activeCount, stepForward, stepBackward, goToSlide, toggleBlackout, onNavigate, docId]);

  useEffect(() => {
    const calc = () => {
      if (presenterView) return;
      const sx = window.innerWidth / SLIDE_WIDTH;
      const sy = window.innerHeight / SLIDE_HEIGHT;
      setScale(Math.min(sx, sy));
    };
    calc();
    window.addEventListener('resize', calc);
    return () => window.removeEventListener('resize', calc);
  }, [presenterView]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (!presenterView || !running) return;
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [presenterView, running]);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      // fullscreen blocked in sandboxed iframes
    }
  };

  const handleEnableRemoteCast = async () => {
    const sid = sessionId ?? `s_${Math.random().toString(36).slice(2, 8)}`;
    setSessionId(sid);
    try {
      await apiFetch(`/api/present/${encodeURIComponent(docId)}/qa/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeSessionId: sid }),
      });
    } catch {
      // still allow local URL copy
    }
    const url = `${window.location.origin}/present/${encodeURIComponent(docId)}?session=${encodeURIComponent(sid)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey('cast');
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // clipboard blocked
    }
  };

  const handleCopyQaUrl = async () => {
    const url = `${window.location.origin}/present/${encodeURIComponent(docId)}/qa`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey('qa');
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // clipboard blocked
    }
  };

  const handleToggleQaOpen = async () => {
    const nextOpen = !qaOpen;
    setQaOpen(nextOpen);
    try {
      await apiFetch(`/api/present/${encodeURIComponent(docId)}/qa/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qaOpen: nextOpen }),
      });
    } catch {
      setQaOpen(!nextOpen);
    }
  };

  const handleFocusQuestion = async (qId: string | null) => {
    const nextFocus = focusedQuestion?.id === qId ? null : qId;
    try {
      const res = await apiFetch(`/api/present/${encodeURIComponent(docId)}/qa/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ focusedQuestionId: nextFocus }),
      });
      if (res.ok) {
        const data = (await res.json()) as { focusedQuestion: PublicQaQuestion | null };
        setFocusedQuestion(data.focusedQuestion ?? null);
      }
    } catch {
      // ignore
    }
  };

  const handlePatchQuestion = async (qId: string, patch: { answered?: boolean; pinned?: boolean }) => {
    try {
      await apiFetch(`/api/present/${encodeURIComponent(docId)}/qa/${encodeURIComponent(qId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    } catch {
      // ignore
    }
  };

  const handleDeleteQuestion = async (qId: string) => {
    try {
      await apiFetch(`/api/present/${encodeURIComponent(docId)}/qa/${encodeURIComponent(qId)}`, {
        method: 'DELETE',
      });
    } catch {
      // ignore
    }
  };

  const theme = themeBundle.theme ?? getThemeById(themeId);
  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (state.loading || !current) {
    return (
      <div className="h-screen bg-slate-950 text-white flex items-center justify-center text-sm">
        Loading presentation…
      </div>
    );
  }

  const transitionClass = transitionKey > 0 ? getTransitionCssClass(current.transition?.kind) : '';
  const unansweredCount = qaQuestions.filter((q) => !q.answered).length;
  const qaUrl = `${window.location.origin}/present/${encodeURIComponent(docId)}/qa`;

  // --- PRESENTER VIEW ---
  if (presenterView) {
    return (
      <div className="h-screen bg-slate-950 text-slate-100 flex flex-col overflow-hidden">
        <header className="h-14 px-5 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-4 min-w-0">
            <span className="font-display text-sm font-semibold whitespace-nowrap">Presenter view</span>
            <span className="text-xs text-slate-400 tabular-nums whitespace-nowrap">
              Slide {clampedIndex + 1} of {activeCount}
              {currentAnimPlan.totalClickSteps > 0 && ` · Step ${animStep}/${currentAnimPlan.totalClickSteps}`}
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleEnableRemoteCast()}
              title="Copy remote cast link"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 text-xs text-slate-200 cursor-pointer"
            >
              {copiedKey === 'cast' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Cast className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'cast' ? 'Cast link copied' : sessionId ? `Cast: ${sessionId}` : 'Cast session'}</span>
            </button>

            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1">
              <span className="font-mono text-sm tabular-nums">{formatTimer(elapsed)}</span>
              <button
                type="button"
                onClick={() => setRunning((r) => !r)}
                aria-label={running ? 'Pause timer' : 'Resume timer'}
                className="p-1 hover:text-white text-slate-400 cursor-pointer"
              >
                {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setElapsed(0)}
                aria-label="Reset timer"
                className="p-1 hover:text-white text-slate-400 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigate(`/present/${encodeURIComponent(docId)}`)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Slideshow</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate(`/slides/${encodeURIComponent(docId)}`)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
            >
              Exit
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-5 p-5 overflow-hidden">
          {/* Left: Current slide & controls */}
          <div className="lg:col-span-7 flex flex-col gap-3 min-h-0">
            <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
              <span className="inline-flex items-center gap-2">
                Current slide
                {current.skipped && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/60 text-amber-300 text-[10px]">
                    <SkipForward className="w-3 h-3" /> Skipped in slideshow
                  </span>
                )}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleBlackout('black')}
                  className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer ${
                    blackout === 'black' ? 'bg-black border-amber-500 text-amber-300' : 'border-slate-700 hover:bg-slate-800'
                  }`}
                >
                  Black (B)
                </button>
                <button
                  type="button"
                  onClick={() => toggleBlackout('white')}
                  className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer ${
                    blackout === 'white' ? 'bg-white border-amber-500 text-slate-900' : 'border-slate-700 hover:bg-slate-800'
                  }`}
                >
                  White (W)
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 flex items-center justify-center bg-black/50 rounded-xl p-4 overflow-hidden relative">
              {blackout !== 'none' && (
                <div
                  className={`absolute top-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-semibold z-20 ${
                    blackout === 'black' ? 'bg-black text-amber-300 border border-amber-500/60' : 'bg-white text-slate-900'
                  }`}
                >
                  Screen is {blackout} — click to resume
                </div>
              )}
              <div style={{ width: 640, height: 360 }} className="rounded overflow-hidden shadow-lg shrink-0">
                <div style={{ transform: 'scale(0.666667)', transformOrigin: 'top left' }}>
                  <SlideSurface
                    slide={current}
                    themeBackground={theme.background}
                    themeBundle={themeBundle}
                    slideNumber={clampedIndex + 1}
                    animationStep={currentAnimPlan.totalClickSteps > 0 ? animStep : undefined}
                    animateCurrentStep={animateStep}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={stepBackward}
                disabled={clampedIndex === 0 && animStep === 0 && blackout === 'none'}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" /> Previous
              </button>
              <button
                type="button"
                onClick={stepForward}
                disabled={clampedIndex >= activeCount - 1 && animStep >= currentAnimPlan.totalClickSteps && blackout === 'none'}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-sm font-medium disabled:opacity-35 cursor-pointer"
              >
                {animStep < currentAnimPlan.totalClickSteps ? `Next step (${animStep + 1}/${currentAnimPlan.totalClickSteps})` : 'Next'}
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Compact slide jump strip */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 thin-scrollbar">
              {playableSlides.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => goToSlide(i, 0)}
                  className={`shrink-0 px-2.5 py-1 rounded-md text-[11px] font-mono tabular-nums border cursor-pointer ${
                    i === clampedIndex
                      ? 'bg-amber-600 border-amber-500 text-white'
                      : s.skipped
                        ? 'bg-slate-900 border-slate-800 text-slate-500 line-through'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          </div>

          {/* Right: Next slide + Speaker Notes / Audience Q&A tabs */}
          <div className="lg:col-span-5 flex flex-col gap-4 min-h-0 overflow-hidden">
            <div className="shrink-0">
              <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-2">
                <span>Next slide</span>
                {next?.skipped && <span className="text-[10px] text-amber-300">Skipped</span>}
              </div>
              {next ? (
                <div style={{ width: 288, height: 162 }} className="rounded overflow-hidden border border-slate-800 bg-black">
                  <div style={{ transform: 'scale(0.3)', transformOrigin: 'top left' }}>
                    <SlideSurface slide={next} themeBackground={theme.background} themeBundle={themeBundle} slideNumber={clampedIndex + 2} />
                  </div>
                </div>
              ) : (
                <div className="h-[140px] rounded border border-slate-800 flex items-center justify-center text-xs text-slate-500">
                  End of presentation
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0 flex flex-col bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              {/* Tabs */}
              <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 shrink-0">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSideTab('notes')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium cursor-pointer ${
                      sideTab === 'notes' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" /> Speaker notes
                  </button>
                  <button
                    type="button"
                    onClick={() => setSideTab('qa')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium cursor-pointer ${
                      sideTab === 'qa' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Audience Q&A
                    {unansweredCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-amber-600 text-white text-[10px] font-bold tabular-nums">
                        {unansweredCount}
                      </span>
                    )}
                  </button>
                </div>

                {sideTab === 'notes' && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setNotesFontSize((s) => Math.max(12, s - 2))}
                      aria-label="Decrease notes font size"
                      className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-mono text-slate-400 w-7 text-center">{notesFontSize}</span>
                    <button
                      type="button"
                      onClick={() => setNotesFontSize((s) => Math.min(32, s + 2))}
                      aria-label="Increase notes font size"
                      className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {sideTab === 'notes' ? (
                <div
                  style={{ fontSize: notesFontSize }}
                  className="flex-1 p-4 text-slate-200 leading-relaxed overflow-y-auto whitespace-pre-wrap thin-scrollbar"
                >
                  {current.notes || 'No speaker notes for this slide.'}
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col">
                  <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-950/40 shrink-0">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wide text-slate-400">Audience link</div>
                      <div className="text-[11px] font-mono text-amber-300 truncate">{qaUrl}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyQaUrl()}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                        title="Copy Q&A link"
                      >
                        {copiedKey === 'qa' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleQaOpen()}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                          qaOpen ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-300'
                        }`}
                      >
                        {qaOpen ? 'Open' : 'Paused'}
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-3 space-y-2 thin-scrollbar">
                    {qaQuestions.length === 0 ? (
                      <p className="text-xs text-slate-500 text-center py-8">
                        Share the Q&A link above to collect live audience questions.
                      </p>
                    ) : (
                      qaQuestions.map((q) => {
                        const isOnScreen = focusedQuestion?.id === q.id;
                        return (
                          <div
                            key={q.id}
                            className={`rounded-xl border p-3 space-y-2 ${
                              isOnScreen
                                ? 'border-amber-500 bg-amber-950/30'
                                : q.answered
                                  ? 'border-slate-800 bg-slate-950/40 opacity-60'
                                  : 'border-slate-800 bg-slate-950/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-slate-200 truncate">{q.author}</span>
                              <span className="inline-flex items-center gap-1 text-amber-300 font-mono tabular-nums shrink-0">
                                <ThumbsUp className="w-3 h-3" /> {q.votes}
                              </span>
                            </div>
                            <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">{q.text}</p>
                            <div className="flex items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => void handleFocusQuestion(q.id)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                                  isOnScreen ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                                }`}
                              >
                                <Radio className="w-3 h-3" /> {isOnScreen ? 'Hide' : 'Present'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handlePatchQuestion(q.id, { pinned: !q.pinned })}
                                className={`p-1 rounded text-[10px] cursor-pointer ${
                                  q.pinned ? 'bg-amber-900/60 text-amber-300' : 'bg-slate-800 text-slate-400 hover:text-white'
                                }`}
                                title="Pin question"
                              >
                                <Pin className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handlePatchQuestion(q.id, { answered: !q.answered })}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] cursor-pointer ${
                                  q.answered ? 'bg-emerald-900/60 text-emerald-300' : 'bg-slate-800 text-slate-300 hover:text-white'
                                }`}
                              >
                                <Check className="w-3 h-3" /> {q.answered ? 'Answered' : 'Done'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteQuestion(q.id)}
                                className="ml-auto p-1 rounded bg-slate-800 text-slate-400 hover:text-red-400 cursor-pointer"
                                title="Delete question"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- MAIN SLIDESHOW RUNTIME ---
  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    pokeControls();
    if (!laser) return;
    const now = Date.now();
    const nextPt: LaserPoint = { x: e.clientX, y: e.clientY, ts: now };
    setLaserTrail((prev) => [...prev.filter((p) => now - p.ts < LASER_TRAIL_MS).slice(-32), nextPt]);
    if (now - lastRemoteLaserRef.current > 40) {
      lastRemoteLaserRef.current = now;
      broadcastState({
        index: clampedIndex,
        animStep,
        blackout,
        laser: {
          active: true,
          x: e.clientX / Math.max(1, window.innerWidth),
          y: e.clientY / Math.max(1, window.innerHeight),
        },
      });
    }
  };

  const nowTs = Date.now();
  const latestLaserPt = laserTrail.length > 0 ? laserTrail[laserTrail.length - 1] : null;

  return (
    <div
      className={`h-screen w-screen flex items-center justify-center relative overflow-hidden ${
        blackout === 'white' ? 'bg-white' : 'bg-black'
      } ${laser ? 'cursor-none' : 'cursor-pointer'}`}
      onClick={stepForward}
      onMouseMove={handleStageMouseMove}
      onMouseEnter={pokeControls}
    >
      {blackout !== 'none' ? (
        <div className={`text-xs ${blackout === 'white' ? 'text-slate-400' : 'text-slate-600'}`}>
          {blackout === 'white' ? 'White' : 'Black'} screen — press {blackout === 'white' ? 'W' : 'B'} or click to resume
        </div>
      ) : (
        <div
          key={`${current.id}-${transitionKey}`}
          style={{
            width: SLIDE_WIDTH * scale,
            height: SLIDE_HEIGHT * scale,
            ['--wd-tr-dur' as string]: `${current.transition?.durationMs ?? 450}ms`,
          }}
          className={`relative overflow-hidden shadow-2xl ${transitionClass}`}
        >
          <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}>
            <SlideSurface
              slide={current}
              themeBackground={theme.background}
              themeBundle={themeBundle}
              slideNumber={clampedIndex + 1}
              animationStep={currentAnimPlan.totalClickSteps > 0 ? animStep : undefined}
              animateCurrentStep={animateStep}
            />
          </div>
        </div>
      )}

      {/* Focused Audience Q&A Question Overlay */}
      {focusedQuestion && blackout === 'none' && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed bottom-16 right-6 max-w-md bg-white/95 backdrop-blur border border-amber-200 rounded-2xl shadow-2xl p-4 z-40 animate-m3-pop"
        >
          <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
            <span className="inline-flex items-center gap-1 font-semibold text-[#C2591A] uppercase tracking-wide">
              <Radio className="w-3 h-3" /> Audience Q&A · {focusedQuestion.author}
            </span>
            <button
              type="button"
              onClick={() => void handleFocusQuestion(null)}
              className="p-0.5 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
              aria-label="Dismiss question overlay"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-sm text-slate-900 font-medium leading-snug">{focusedQuestion.text}</p>
        </div>
      )}

      {/* Fading Laser Pointer Trail */}
      {laserTrail.length > 0 && (
        <svg className="fixed inset-0 w-screen h-screen pointer-events-none z-50">
          {laserTrail.slice(1).map((pt, i) => {
            const prev = laserTrail[i];
            const age = nowTs - pt.ts;
            const alpha = Math.max(0, 1 - age / LASER_TRAIL_MS);
            return (
              <line
                key={`${pt.ts}-${i}`}
                x1={prev.x}
                y1={prev.y}
                x2={pt.x}
                y2={pt.y}
                stroke={`rgba(239, 68, 68, ${(alpha * 0.85).toFixed(3)})`}
                strokeWidth={Math.max(1.5, alpha * 6)}
                strokeLinecap="round"
              />
            );
          })}
          {latestLaserPt && (
            <>
              <circle
                cx={latestLaserPt.x}
                cy={latestLaserPt.y}
                r={12}
                fill="rgba(239, 68, 68, 0.25)"
              />
              <circle
                cx={latestLaserPt.x}
                cy={latestLaserPt.y}
                r={5.5}
                fill="#ef4444"
                stroke="#fee2e2"
                strokeWidth={1.5}
              />
            </>
          )}
        </svg>
      )}

      {/* N + Enter Jump-to-slide Overlay */}
      {jumpActive && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed top-6 left-1/2 -translate-x-1/2 bg-slate-900/95 text-white border border-slate-700 rounded-2xl px-5 py-3 shadow-2xl z-50 flex items-center gap-3"
        >
          <span className="text-xs text-slate-400">Jump to slide (1–{activeCount}):</span>
          <span className="font-mono text-lg font-bold min-w-[3ch] text-amber-300 tabular-nums">
            {jumpBuffer || '_'}
          </span>
          <span className="text-[10px] text-slate-500">Enter · Esc</span>
        </div>
      )}

      {/* Floating bottom-left hover bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={() => {
          setControlsVisible(true);
          if (hideBarTimerRef.current !== null) window.clearTimeout(hideBarTimerRef.current);
        }}
        className={`fixed bottom-4 left-4 bg-slate-900/80 hover:bg-slate-900/95 backdrop-blur-md text-white rounded-full px-2.5 py-1.5 flex items-center gap-1.5 text-xs z-40 transition-opacity duration-200 border border-white/10 shadow-lg ${
          controlsVisible ? 'opacity-100' : 'opacity-0 hover:opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={stepBackward}
          disabled={clampedIndex === 0 && animStep === 0 && blackout === 'none'}
          aria-label="Previous slide"
          className="p-1.5 rounded-full hover:bg-white/15 disabled:opacity-35 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="font-mono tabular-nums px-1 text-[12px]">
          {clampedIndex + 1} / {activeCount}
        </span>
        <button
          type="button"
          onClick={stepForward}
          disabled={clampedIndex >= activeCount - 1 && animStep >= currentAnimPlan.totalClickSteps && blackout === 'none'}
          aria-label="Next slide"
          className="p-1.5 rounded-full hover:bg-white/15 disabled:opacity-35 cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-white/20 mx-0.5" />
        <button
          type="button"
          onClick={() => setLaser((v) => !v)}
          aria-label="Toggle laser pointer"
          title="Laser pointer (L)"
          className={`p-1.5 rounded-full cursor-pointer ${laser ? 'bg-red-500/45 text-red-200' : 'hover:bg-white/15'}`}
        >
          <CircleDot className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => toggleBlackout('black')}
          aria-label="Black screen"
          title="Black screen (B) · White screen (W)"
          className={`px-2 py-1 rounded-full text-[10px] font-bold cursor-pointer ${blackout === 'black' ? 'bg-amber-500 text-slate-950' : 'hover:bg-white/15'}`}
        >
          B
        </button>
        <button
          type="button"
          onClick={() => {
            setJumpActive(true);
            setJumpBuffer('');
          }}
          aria-label="Jump to slide"
          title="Jump to slide (N + Enter)"
          className="px-2 py-1 rounded-full text-[10px] font-bold hover:bg-white/15 cursor-pointer"
        >
          #
        </button>
        <button
          type="button"
          onClick={() => onNavigate(`/present/${encodeURIComponent(docId)}/presenter`)}
          aria-label="Open Presenter view"
          title="Presenter view & Q&A"
          className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
        >
          <MessageSquare className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          aria-label="Toggle fullscreen"
          title="Fullscreen"
          className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => onNavigate(`/slides/${encodeURIComponent(docId)}`)}
          aria-label="Exit slideshow"
          title="Exit (Esc)"
          className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
