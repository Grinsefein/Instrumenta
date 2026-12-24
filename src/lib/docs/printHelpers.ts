/**
 * Promotes a table's leading all-<th> header row from <tbody> into a real
 * <thead> so browsers repeat it automatically across printed/PDF pages.
 * Operates strictly on cloned/export HTML — never mutates live ProseMirror DOM.
 */
export function promoteTableHeadersInRoot(root: ParentNode): number {
  let promoted = 0;
  const tables = root.querySelectorAll('table');
  for (const table of Array.from(tables)) {
    if (table.querySelector(':scope > thead')) continue;
    const tbody = table.querySelector(':scope > tbody');
    const firstRow = tbody
      ? (tbody.querySelector(':scope > tr') as HTMLTableRowElement | null)
      : (table.querySelector(':scope > tr') as HTMLTableRowElement | null);
    if (!firstRow) continue;
    const cells = Array.from(firstRow.children);
    if (cells.length === 0 || !cells.every((c) => c.tagName === 'TH')) continue;
    // Do not strip the only row out of tbody if there are no data rows
    const nextRow = firstRow.nextElementSibling;
    if (!nextRow) continue;
    const thead = table.ownerDocument.createElement('thead');
    thead.appendChild(firstRow);
    if (tbody) {
      table.insertBefore(thead, tbody);
    } else {
      table.insertBefore(thead, table.firstChild);
    }
    promoted += 1;
  }
  return promoted;
}

/**
 * Strips screen-only pagination spacers and repeated header overlays from a
 * cloned DOM subtree and promotes leading all-<th> rows to <thead>.
 */
export function prepareRootForPrint(root: ParentNode): void {
  root.querySelectorAll('.workdesk-line-spacer, .workdesk-repeated-th-cell').forEach((el) => el.remove());
  root.querySelectorAll('[data-page-spacer], [data-page-item-spacer], [data-page-cell-pad], [data-page-row-break], [data-page-row-end]').forEach((el) => {
    const h = el as HTMLElement;
    h.removeAttribute('data-page-spacer');
    h.removeAttribute('data-page-item-spacer');
    h.removeAttribute('data-page-cell-pad');
    h.removeAttribute('data-page-row-break');
    h.removeAttribute('data-page-row-end');
    h.style.removeProperty('margin-top');
    h.style.removeProperty('padding-top');
    h.style.removeProperty('--wd-row-break-spacer');
    h.style.removeProperty('--wd-row-header-height');
  });
  promoteTableHeadersInRoot(root);
}

/**
 * String-level helper for exported HTML documents: promotes leading all-<th>
 * rows into <thead> and strips screen-only pagination spacers.
 */
export function prepareHtmlForPrint(htmlContent: string): string {
  if (typeof DOMParser === 'undefined') return htmlContent;
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlContent, 'text/html');
  prepareRootForPrint(doc.body);
  return doc.body.innerHTML;
}
