import { apiFetch } from '../auth';

export type ServerExportFormat =
  | 'pdf'
  | 'docx'
  | 'xlsx'
  | 'pptx'
  | 'csv'
  | 'rtf'
  | 'odt'
  | 'ods'
  | 'odp'
  | 'epub';

export interface ServerExportJob {
  id: string;
  docId: string;
  format: ServerExportFormat;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  progress: number;
  message: string;
  filename: string;
  mimeType: string;
  sizeBytes?: number;
  error?: string;
  pollUrl: string;
  streamUrl: string;
  downloadUrl: string;
}

export interface ServerExportCapabilities {
  chromiumAvailable: boolean;
  libreOfficeAvailable: boolean;
  bundledFontsCount: number;
  fontconfigInstalled: boolean;
  supportedFormats: ServerExportFormat[];
}

export async function fetchServerExportCapabilities(): Promise<ServerExportCapabilities> {
  const res = await apiFetch('/api/exports/capabilities');
  if (!res.ok) throw new Error(`Failed to fetch export capabilities (${res.status})`);
  return (await res.json()) as ServerExportCapabilities;
}

function showTransientBanner(message: string, tone: 'info' | 'error' | 'success'): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById('workdesk-export-banner');
  existing?.remove();

  const el = document.createElement('div');
  el.id = 'workdesk-export-banner';
  el.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  const bg = tone === 'error' ? '#B91C1C' : tone === 'success' ? '#047857' : '#1E293B';
  el.style.cssText = [
    'position:fixed',
    'bottom:20px',
    'right:20px',
    'z-index:9999',
    `background:${bg}`,
    'color:#ffffff',
    'padding:10px 14px',
    'border-radius:10px',
    'font-size:13px',
    'line-height:1.4',
    'max-width:380px',
    'box-shadow:0 10px 25px rgba(15,23,42,0.25)',
    'font-family:system-ui,-apple-system,sans-serif',
  ].join(';');
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), tone === 'error' ? 7500 : 3500);
}

/**
 * Enqueues an async server-side export job, polls until completion,
 * and triggers a file download with the authenticated response blob.
 */
export async function requestServerExport(
  docId: string,
  format: ServerExportFormat,
  options?: { onProgress?: (job: ServerExportJob) => void; notify?: (message: string, tone: 'info' | 'error' | 'success') => void },
): Promise<ServerExportJob> {
  const notify = options?.notify ?? showTransientBanner;
  notify(`Starting server .${format.toUpperCase()} export…`, 'info');

  const createRes = await apiFetch(`/api/docs/${encodeURIComponent(docId)}/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ format }),
  });

  if (!createRes.ok) {
    const errBody = (await createRes.json().catch(() => ({}))) as { error?: string };
    const message = errBody.error || `Export failed to start (${createRes.status})`;
    notify(message, 'error');
    throw new Error(message);
  }

  let job = (await createRes.json()) as ServerExportJob;
  options?.onProgress?.(job);

  const deadline = Date.now() + 90_000;
  while (job.status === 'queued' || job.status === 'processing') {
    if (Date.now() > deadline) {
      const timeoutMsg = 'Server export timed out.';
      notify(timeoutMsg, 'error');
      throw new Error(timeoutMsg);
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 400));
    const pollRes = await apiFetch(job.pollUrl);
    if (!pollRes.ok) {
      const errBody = (await pollRes.json().catch(() => ({}))) as { error?: string };
      const message = errBody.error || `Unable to check export status (${pollRes.status})`;
      notify(message, 'error');
      throw new Error(message);
    }
    job = (await pollRes.json()) as ServerExportJob;
    options?.onProgress?.(job);
  }

  if (job.status === 'failed') {
    const message = job.error || 'Server export failed.';
    notify(message, 'error');
    throw new Error(message);
  }

  const dlRes = await apiFetch(job.downloadUrl);
  if (!dlRes.ok) {
    const errBody = (await dlRes.json().catch(() => ({}))) as { error?: string };
    const message = errBody.error || `Failed to download export (${dlRes.status})`;
    notify(message, 'error');
    throw new Error(message);
  }

  const blob = await dlRes.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = job.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  notify(`Downloaded ${job.filename}`, 'success');
  return job;
}
