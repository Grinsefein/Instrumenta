const ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

export function isValidDocId(id: string): boolean {
  return typeof id === 'string' && ID_PATTERN.test(id);
}

export function sanitizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '#';
  // Allow relative asset paths served by the app itself
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? '#' : trimmed;
  }
  // Allow safe raster data URLs for uploaded inline images
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  // Guard against spreadsheet formula injection when opened in Excel/Sheets
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replaceAll('"', '""')}"`;
  }
  return neutralized;
}

const ALLOWED_TAGS = new Set([
  'p', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'b', 'em', 'i', 'u', 's', 'del', 'sub', 'sup',
  'code', 'pre', 'blockquote', 'hr',
  'ul', 'ol', 'li',
  'a', 'img',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'span', 'div', 'mark',
]);

const ALLOWED_ATTRS = new Set(['href', 'src', 'alt', 'title', 'colspan', 'rowspan']);

export function sanitizeHtmlString(html: string): string {
  if (!html) return '';
  // Strip script/style/iframe/object/embed tags and contents first (works identically in Node & browser)
  let cleaned = html
    .replace(/<(script|style|iframe|object|embed|svg|math)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|link|meta)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Filter tags and attributes with strict allowlist
  cleaned = cleaned.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (match, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    if (match.startsWith('</')) return `</${tag}>`;

    const keptAttrs: string[] = [];
    const attrRegex = /([a-zA-Z0-9-:]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRegex.exec(rawAttrs)) !== null) {
      const name = attrMatch[1].toLowerCase();
      const val = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';
      if (!ALLOWED_ATTRS.has(name)) continue;
      if (name === 'href' || name === 'src') {
        const safe = sanitizeUrl(val);
        if (safe === '#') continue;
        keptAttrs.push(`${name}="${escapeHtml(safe)}"`);
      } else {
        keptAttrs.push(`${name}="${escapeHtml(val)}"`);
      }
    }
    if (tag === 'a') {
      keptAttrs.push('rel="noopener noreferrer"');
    }
    return keptAttrs.length > 0 ? `<${tag} ${keptAttrs.join(' ')}>` : `<${tag}>`;
  });

  return cleaned;
}

export async function sanitizeHtml(html: string): Promise<string> {
  if (typeof window !== 'undefined') {
    const mod = await import('dompurify');
    const DOMPurify = mod.default;
    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS: Array.from(ALLOWED_TAGS),
      ALLOWED_ATTR: Array.from(ALLOWED_ATTRS),
      ALLOW_DATA_ATTR: false,
      ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|\/(?!\/)|data:image\/(?:png|jpe?g|webp|gif);base64,)/i,
    });
  }
  return sanitizeHtmlString(html);
}

export function isRoleAtLeast(role: string | undefined, required: 'none' | 'viewer' | 'commenter' | 'editor' | 'owner'): boolean {
  const rank: Record<string, number> = { none: 0, viewer: 1, commenter: 2, editor: 3, owner: 4 };
  return (rank[role ?? 'none'] ?? 0) >= rank[required];
}
