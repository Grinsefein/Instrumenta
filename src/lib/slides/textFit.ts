/**
 * Pure binary-search text autofit calculator.
 * Usable deterministically in both Node unit tests and browser rendering.
 */
export function estimateWrappedTextHeight(
  text: string,
  boxWidth: number,
  fontSize: number,
  lineHeight = 1.4,
  padding = 4,
): number {
  const innerW = Math.max(16, boxWidth - padding * 2);
  const avgCharW = Math.max(4, fontSize * 0.54);
  const maxCharsPerLine = Math.max(1, Math.floor(innerW / avgCharW));
  let lineCount = 0;

  for (const para of (text || '').split(/\r?\n/)) {
    if (!para) {
      lineCount += 1;
      continue;
    }
    const words = para.split(/\s+/);
    let lineLen = 0;
    let paraLines = 1;
    for (const word of words) {
      if (lineLen === 0) {
        if (word.length > maxCharsPerLine) {
          paraLines += Math.floor((word.length - 1) / maxCharsPerLine);
          lineLen = ((word.length - 1) % maxCharsPerLine) + 1;
        } else {
          lineLen = word.length;
        }
      } else if (lineLen + 1 + word.length <= maxCharsPerLine) {
        lineLen += 1 + word.length;
      } else {
        paraLines += 1;
        if (word.length > maxCharsPerLine) {
          paraLines += Math.floor((word.length - 1) / maxCharsPerLine);
          lineLen = ((word.length - 1) % maxCharsPerLine) + 1;
        } else {
          lineLen = word.length;
        }
      }
    }
    lineCount += paraLines;
  }

  return Math.max(fontSize * lineHeight, lineCount * fontSize * lineHeight) + padding * 2;
}

/**
 * Finds the largest integer font size in `[minFontSize, baseFontSize]` whose measured height
 * fits within `maxHeight` using binary search.
 */
export function binarySearchFontSize(
  measureHeight: (fontSize: number) => number,
  baseFontSize: number,
  maxHeight: number,
  minFontSize = 8,
): number {
  const maxFs = Math.max(minFontSize, Math.round(baseFontSize));
  if (measureHeight(maxFs) <= maxHeight) return maxFs;

  let lo = Math.max(6, Math.round(minFontSize));
  let hi = maxFs;
  let best = lo;

  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (measureHeight(mid) <= maxHeight) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

/**
 * High-level helper: returns effective font size for an element with `autofit: 'shrink'`.
 */
export function computeFittedFontSize(options: {
  text: string;
  boxWidth: number;
  boxHeight: number;
  baseFontSize: number;
  lineHeight?: number;
  padding?: number;
  minFontSize?: number;
}): number {
  const { text, boxWidth, boxHeight, baseFontSize, lineHeight = 1.4, padding = 4, minFontSize = 8 } = options;
  if (!text || boxHeight <= 0 || boxWidth <= 0) return baseFontSize;
  return binarySearchFontSize(
    (fs) => estimateWrappedTextHeight(text, boxWidth, fs, lineHeight, padding),
    baseFontSize,
    boxHeight,
    minFontSize,
  );
}
