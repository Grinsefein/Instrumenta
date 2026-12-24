import { useEffect, useState } from 'react';
import { Download, Share, PlusSquare, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

export function PWAInstallButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [standalone, setStandalone] = useState<boolean>(() => isStandaloneMode());
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = (e: MediaQueryListEvent) => setStandalone(e.matches);
    mq.addEventListener('change', handleDisplayChange);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setDeferredPrompt(null);
      setStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      mq.removeEventListener('change', handleDisplayChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (standalone) return null;

  const canShowIos = isIosSafari() && !deferredPrompt;
  if (!deferredPrompt && !canShowIos) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      try {
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setDeferredPrompt(null);
        }
      } catch {
        // Ignore dismissed prompt errors
      }
      return;
    }
    if (canShowIos) {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        data-testid="pwa-install-button"
        onClick={handleClick}
        title="Install Workdesk app"
        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-[#D3E3FD] bg-[#EDF2FA] hover:bg-[#D3E3FD]/70 text-[#0B57D0] text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4" />
        <span className="hidden md:inline">Install App</span>
      </button>

      {showIosGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install Workdesk on iOS"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-[#E1E3E1]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[16px] font-semibold text-[#1F1F1F]">Install Workdesk</h2>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                aria-label="Close install guide"
                className="p-1.5 rounded-full hover:bg-[#F1F3F4] text-[#5F6368]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[13px] text-[#444746] mb-4">
              Add Workdesk to your Home Screen for full-screen editing and offline access.
            </p>
            <ol className="space-y-3 text-[13px] text-[#1F1F1F]">
              <li className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-[#EDF2FA] text-[#0B57D0] flex items-center justify-center shrink-0">
                  <Share className="w-4 h-4" />
                </span>
                <span>Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-[#EDF2FA] text-[#0B57D0] flex items-center justify-center shrink-0">
                  <PlusSquare className="w-4 h-4" />
                </span>
                <span>Scroll down and select <strong>Add to Home Screen</strong>.</span>
              </li>
            </ol>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="px-4 py-1.5 rounded-full bg-[#0B57D0] text-white text-[13px] font-medium hover:bg-[#0842A0]"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
