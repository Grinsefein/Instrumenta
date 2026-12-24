import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { HomeHub } from './pages/HomeHub';
import { I18nProvider } from './lib/i18n';
import { SnackbarProvider } from './components/expressive/SnackbarProvider';
import { bootstrapAuth } from './lib/auth';

const DocsEditor = lazy(() => import('./pages/DocsEditor'));
const SheetsEditor = lazy(() => import('./pages/SheetsEditor'));
const SlidesEditor = lazy(() => import('./pages/SlidesEditor'));
const PresentMode = lazy(() => import('./pages/PresentMode'));
const PresentQaView = lazy(() => import('./pages/PresentQaView'));
const FormsEditor = lazy(() => import('./pages/FormsEditor'));
const FormRespondentView = lazy(() => import('./pages/FormRespondentView'));
const PrintView = lazy(() => import('./pages/PrintView'));

function EditorFallback() {
  return (
    <div className="h-screen bg-[#F6F8FA] flex flex-col">
      <div className="h-20 bg-white border-b border-slate-200 animate-pulse" />
      <div className="flex-1 flex items-center justify-center">
        <div className="text-sm text-slate-400">Loading editor…</div>
      </div>
    </div>
  );
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname || '/');

  useEffect(() => {
    void bootstrapAuth();
  }, []);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    const cleanPath = nextPath.split('?')[0] || '/';
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(cleanPath);
  }, []);

  const renderRoute = () => {
    // Match routes cleanly
    const printMatch = /^\/print\/([^/]+)$/.exec(pathname);
    if (printMatch) {
      return (
        <Suspense fallback={<div className="min-h-screen bg-white" />}>
          <PrintView docId={safeDecodeURIComponent(printMatch[1])} />
        </Suspense>
      );
    }

    const presentQaMatch = /^\/present\/([^/]+)\/qa$/.exec(pathname);
    if (presentQaMatch) {
      return (
        <Suspense fallback={<EditorFallback />}>
          <PresentQaView docId={safeDecodeURIComponent(presentQaMatch[1])} onNavigate={navigate} />
        </Suspense>
      );
    }

    const presentPresenterMatch = /^\/present\/([^/]+)\/presenter$/.exec(pathname);
    if (presentPresenterMatch) {
      return (
        <Suspense fallback={<EditorFallback />}>
          <PresentMode docId={safeDecodeURIComponent(presentPresenterMatch[1])} presenterView onNavigate={navigate} />
        </Suspense>
      );
    }

    const presentMatch = /^\/present\/([^/]+)$/.exec(pathname);
    if (presentMatch) {
      return (
        <Suspense fallback={<EditorFallback />}>
          <PresentMode docId={safeDecodeURIComponent(presentMatch[1])} onNavigate={navigate} />
        </Suspense>
      );
    }

    const docMatch = /^\/docs\/([^/]+)$/.exec(pathname);
    if (docMatch) {
      return (
        <Suspense fallback={<EditorFallback />}>
          <DocsEditor docId={safeDecodeURIComponent(docMatch[1])} onNavigate={navigate} />
        </Suspense>
      );
    }

    const sheetMatch = /^\/sheets\/([^/]+)$/.exec(pathname);
    if (sheetMatch) {
      return (
        <Suspense fallback={<EditorFallback />}>
          <SheetsEditor docId={safeDecodeURIComponent(sheetMatch[1])} onNavigate={navigate} />
        </Suspense>
      );
    }

    const slideMatch = /^\/slides\/([^/]+)$/.exec(pathname);
    if (slideMatch) {
      return (
        <Suspense fallback={<EditorFallback />}>
          <SlidesEditor docId={safeDecodeURIComponent(slideMatch[1])} onNavigate={navigate} />
        </Suspense>
      );
    }

    const formShortMatch = /^\/f\/([^/]+)$/.exec(pathname);
    if (formShortMatch) {
      return (
        <Suspense fallback={<EditorFallback />}>
          <FormRespondentView shortSlug={safeDecodeURIComponent(formShortMatch[1])} onNavigate={navigate} />
        </Suspense>
      );
    }

    const formViewMatch = /^\/forms\/([^/]+)\/view$/.exec(pathname);
    if (formViewMatch) {
      return (
        <Suspense fallback={<EditorFallback />}>
          <FormRespondentView docId={safeDecodeURIComponent(formViewMatch[1])} onNavigate={navigate} />
        </Suspense>
      );
    }

    const formMatch = /^\/forms\/([^/]+)$/.exec(pathname);
    if (formMatch) {
      return (
        <Suspense fallback={<EditorFallback />}>
          <FormsEditor docId={safeDecodeURIComponent(formMatch[1])} onNavigate={navigate} />
        </Suspense>
      );
    }

    const initialSection =
      pathname === '/docs'
        ? 'doc'
        : pathname === '/sheets'
          ? 'sheet'
          : pathname === '/slides'
            ? 'slide'
            : pathname === '/forms'
              ? 'form'
              : 'all';

    return <HomeHub initialSection={initialSection} onNavigate={navigate} />;
  };

  return (
    <I18nProvider>
      <SnackbarProvider>{renderRoute()}</SnackbarProvider>
    </I18nProvider>
  );
}
