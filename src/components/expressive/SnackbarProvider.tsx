import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useRef,
  type ReactNode,
} from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

export type SnackbarTone = 'info' | 'success' | 'error';

export interface SnackbarOptions {
  message: string;
  tone?: SnackbarTone;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface ActiveSnackbar extends SnackbarOptions {
  id: number;
}

interface SnackbarContextValue {
  showSnackbar: (opts: SnackbarOptions | string) => void;
}

const SnackbarContext = createContext<SnackbarContextValue>({
  showSnackbar: () => {},
});

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<ActiveSnackbar | null>(null);
  const timerRef = useRef<number | null>(null);
  const counterRef = useRef(1);

  const dismiss = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setItem(null);
  }, []);

  const showSnackbar = useCallback(
    (opts: SnackbarOptions | string) => {
      const normalized: SnackbarOptions =
        typeof opts === 'string' ? { message: opts, tone: 'info' } : opts;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      const id = counterRef.current++;
      setItem({ ...normalized, id });
      const duration = normalized.durationMs ?? 3800;
      timerRef.current = window.setTimeout(() => {
        setItem((curr) => (curr?.id === id ? null : curr));
      }, duration);
    },
    []
  );

  const value = useMemo(() => ({ showSnackbar }), [showSnackbar]);

  return (
    <SnackbarContext.Provider value={value}>
      {children}
      {item && (
        <div
          role="status"
          aria-live="polite"
          data-testid="m3-snackbar"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[120] max-w-[min(92vw,440px)] w-max px-4 py-3 rounded-2xl bg-[#1F2430] text-[#F8FAFD] shadow-[0_10px_32px_rgba(15,23,42,0.28)] flex items-center gap-3 animate-m3-sheet-up"
        >
          {item.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-[#F2B8B5] shrink-0" />
          ) : item.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#A8DAB5] shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-[#A8C7FA] shrink-0" />
          )}
          <span className="text-xs sm:text-sm font-medium leading-snug">{item.message}</span>
          {item.actionLabel && item.onAction && (
            <button
              type="button"
              onClick={() => {
                item.onAction?.();
                dismiss();
              }}
              className="text-xs font-semibold text-[#A8C7FA] hover:text-white px-2 py-1 rounded-full hover:bg-white/10 whitespace-nowrap"
            >
              {item.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss notification"
            className="p-1 rounded-full text-white/70 hover:text-white hover:bg-white/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </SnackbarContext.Provider>
  );
}

export function useSnackbar() {
  return useContext(SnackbarContext);
}
