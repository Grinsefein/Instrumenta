import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSlideSignature,
  renderSlideToSvgDataUrl,
  renderSlideToSvgString,
} from './slideThumbnails';
import type { SlidePage } from '../types';

describe('cached slide SVG thumbnails', () => {
  const sampleSlide: SlidePage = {
    id: 's1',
    notes: '',
    elements: [
      { id: 't1', type: 'text', x: 40, y: 40, w: 300, h: 80, rotation: 0, z: 2, text: 'Hello <script>alert(1)</script> & Co', style: { fontSize: 24, color: '#1F1F1F' } },
      { id: 'c1', type: 'shape', shape: 'callout', x: 400, y: 100, w: 200, h: 100, rotation: 15, z: 1, style: { fill: '#FEEFC3', stroke: '#C2591A', strokeWidth: 2, calloutTailX: 0.3, calloutTailY: 1.3 } },
      { id: 'tb1', type: 'table', x: 40, y: 260, w: 320, h: 90, rotation: 0, z: 3, tableData: [['A', 'B'], ['1', '2']], style: { stroke: '#CBD5E1', strokeWidth: 1 } },
      { id: 'im1', type: 'image', x: 650, y: 80, w: 120, h: 120, rotation: 0, z: 4, src: 'javascript:alert(1)', style: {} },
    ],
  };

  it('escapes XML payloads and strips unsafe image URLs', () => {
    const svg = renderSlideToSvgString(sampleSlide, '#FFFFFF', { slideNumber: 2, showSlideNumber: true });
    assert.ok(!svg.includes('<script>'));
    assert.ok(svg.includes('&lt;script&gt;'));
    assert.ok(svg.includes('&amp; Co'));
    assert.ok(!svg.includes('javascript:alert'));
    assert.ok(svg.includes('<path d="M')); // callout path
    assert.ok(svg.includes('>2</text>')); // slide number badge
    assert.ok(svg.includes('<clipPath id="tclip_t1"><rect x="0" y="0"')); // local clip coords
    assert.ok(svg.includes('Hello') && svg.includes('&lt;script&gt;')); // text element present
  });

  it('produces valid image/svg+xml data URI and tracks signature changes', () => {
    const url = renderSlideToSvgDataUrl(sampleSlide, '#FFFFFF');
    assert.ok(url.startsWith('data:image/svg+xml;charset=utf-8,'));

    const sig1 = computeSlideSignature(sampleSlide, '#FFFFFF', 1, false);
    const modified: SlidePage = {
      ...sampleSlide,
      elements: sampleSlide.elements.map((e) => (e.id === 'c1' ? { ...e, x: 420 } : e)),
    };
    const sig2 = computeSlideSignature(modified, '#FFFFFF', 1, false);
    assert.notEqual(sig1, sig2);
  });
});
