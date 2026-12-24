import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X, Pause, Play, RotateCcw, CircleDot } from 'lucide-react';
import { useDocSession } from '../hooks/useDocSession';
import { SlideSurface } from './SlidesEditor';
import { SLIDE_HEIGHT, SLIDE_WIDTH, getThemeById } from '../lib/slides/themes';
import { normalizeThemeBundle } from '../lib/slides/themeCascade';
import type { SlidePage, SlideThemeBundle } from '../lib/types';

interface PresentModeProps {
  docId: string;
  presenterView?: boolean;
  onNavigate: (path: string) => void;
}

export default function PresentMode({ docId, presenterView = false, onNavigate }: PresentModeProps) {
  const state = useDocSession(docId);
  const [slides, setSlides] = useState<SlidePage[]>([]);
  const [themeId, setThemeId] = useState('editorial-light');
  const [themeBundle, setThemeBundle] = useState<SlideThemeBundle>(() => normalizeThemeBundle(null, 'editorial-light'));
  const [index, setIndex] = useState(0);
  const [blackScreen, setBlackScreen] = useState(false);
  const [laser, setLaser] = useState(false);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const [scale, setScale] = useState(1);

  // Presenter timer
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(true);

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

  // BroadcastChannel synchronization between Slideshow and Presenter View windows
  useEffect(() => {
    const ch = new BroadcastChannel(`workdesk_present_${docId}`);
    ch.onmessage = (e) => {
      if (typeof e.data?.index === 'number') setIndex(e.data.index);
    };
    return () => ch.close();
  }, [docId]);

  const setSlideSynced = (next: number) => {
    const clamped = Math.max(0, Math.min(slides.length - 1, next));
    setIndex(clamped);
    try {
      const ch = new BroadcastChannel(`workdesk_present_${docId}`);
      ch.postMessage({ index: clamped });
      ch.close();
    } catch {
      // BroadcastChannel optional fallback
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        setSlideSynced(index + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setSlideSynced(index - 1);
      } else if (e.key.toLowerCase() === 'b') {
        setBlackScreen((v) => !v);
      } else if (e.key === 'Escape') {
        onNavigate(`/slides/${docId}`);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, slides.length, docId]);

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
    if (!presenterView || !running) return;
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [presenterView, running]);

  const theme = getThemeById(themeId);
  const playableSlides = presenterView
    ? slides
    : slides.some((s) => !s.skipped)
      ? slides.filter((s) => !s.skipped)
      : slides;
  const activeCount = playableSlides.length;
  const current = playableSlides[Math.min(index, Math.max(0, activeCount - 1))];
  const next = playableSlides[index + 1];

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

  if (presenterView) {
    return (
      <div className="h-screen bg-slate-950 text-slate-100 flex flex-col overflow-hidden">
        <header className="h-14 px-5 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-4">
            <span className="font-display text-sm font-semibold">Presenter view</span>
            <span className="text-xs text-slate-400 tabular-nums">
              Slide {index + 1} of {slides.length}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1">
              <span className="font-mono text-sm tabular-nums">{formatTimer(elapsed)}</span>
              <button type="button" onClick={() => setRunning((r) => !r)} aria-label={running ? 'Pause timer' : 'Resume timer'} className="p-1 hover:text-white text-slate-400">
                {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button type="button" onClick={() => setElapsed(0)} aria-label="Reset timer" className="p-1 hover:text-white text-slate-400">
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
            <button type="button" onClick={() => onNavigate(`/slides/${docId}`)} className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 rounded-lg">
              Exit
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 gap-6 p-6 overflow-hidden">
          <div className="lg:col-span-2 flex flex-col gap-4">
            <div className="text-xs text-slate-400 font-medium">Current slide</div>
            <div className="flex-1 flex items-center justify-center bg-black/40 rounded-xl p-4 overflow-hidden">
              <div style={{ width: 640, height: 360 }} className="rounded overflow-hidden shadow-lg shrink-0">
                <div style={{ transform: 'scale(0.666667)', transformOrigin: 'top left' }}>
                  <SlideSurface slide={current} themeBackground={theme.background} themeBundle={themeBundle} slideNumber={index + 1} />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-center gap-3">
              <button type="button" onClick={() => setSlideSynced(index - 1)} disabled={index === 0} className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm disabled:opacity-35">
                <ChevronLeft className="w-4 h-4" /> Previous
              </button>
              <button type="button" onClick={() => setSlideSynced(index + 1)} disabled={index >= slides.length - 1} className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-sm font-medium disabled:opacity-35">
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-4 overflow-hidden">
            <div>
              <div className="text-xs text-slate-400 font-medium mb-2">Next slide</div>
              {next ? (
                <div style={{ width: 320, height: 180 }} className="rounded overflow-hidden border border-slate-800 bg-black">
                  <div style={{ transform: 'scale(0.333333)', transformOrigin: 'top left' }}>
                    <SlideSurface slide={next} themeBackground={theme.background} themeBundle={themeBundle} slideNumber={index + 2} />
                  </div>
                </div>
              ) : (
                <div className="h-[180px] rounded border border-slate-800 flex items-center justify-center text-xs text-slate-500">
                  End of presentation
                </div>
              )}
            </div>
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="text-xs text-slate-400 font-medium mb-2">Speaker notes</div>
              <div className="flex-1 bg-slate-900 border border-slate-800 rounded-xl p-4 text-sm text-slate-200 leading-relaxed overflow-y-auto whitespace-pre-wrap">
                {current.notes || 'No speaker notes for this slide.'}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="h-screen w-screen bg-black flex items-center justify-center relative overflow-hidden cursor-pointer"
      onClick={() => setSlideSynced(index + 1)}
      onMouseMove={(e) => laser && setPointer({ x: e.clientX, y: e.clientY })}
    >
      {blackScreen ? (
        <div className="text-slate-600 text-xs">Black screen — press B to resume</div>
      ) : (
        <div
          style={{
            width: SLIDE_WIDTH * scale,
            height: SLIDE_HEIGHT * scale,
          }}
          className="relative overflow-hidden shadow-2xl"
        >
          <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}>
            <SlideSurface slide={current} themeBackground={theme.background} themeBundle={themeBundle} slideNumber={index + 1} />
          </div>
        </div>
      )}

      {laser && pointer && (
        <div
          style={{ left: pointer.x - 7, top: pointer.y - 7 }}
          className="fixed w-3.5 h-3.5 rounded-full bg-red-500 shadow-[0_0_16px_6px_rgba(239,68,68,0.65)] pointer-events-none z-50"
        />
      )}

      {/* Subtle floating presentation controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-slate-900/80 backdrop-blur text-white rounded-full px-3 py-1.5 flex items-center gap-2 text-xs z-40"
      >
        <button type="button" onClick={() => setSlideSynced(index - 1)} disabled={index === 0} aria-label="Previous slide" className="p-1 rounded-full hover:bg-white/15 disabled:opacity-35">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="font-mono tabular-nums px-1">
          {Math.min(index + 1, activeCount)} / {activeCount}
        </span>
        <button type="button" onClick={() => setSlideSynced(index + 1)} disabled={index >= activeCount - 1} aria-label="Next slide" className="p-1 rounded-full hover:bg-white/15 disabled:opacity-35">
          <ChevronRight className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-white/20 mx-1" />
        <button type="button" onClick={() => setLaser((v) => !v)} aria-label="Toggle laser pointer" title="Laser pointer" className={`p-1 rounded-full ${laser ? 'bg-red-500/40 text-red-200' : 'hover:bg-white/15'}`}>
          <CircleDot className="w-4 h-4" />
        </button>
        <button type="button" onClick={() => onNavigate(`/slides/${docId}`)} aria-label="Exit slideshow" title="Exit (Esc)" className="p-1 rounded-full hover:bg-white/15">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
