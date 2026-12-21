import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  contrastRatio,
  formatContrastRatio,
  hexToRgb,
  hsvToRgb,
  isValidHex,
  normalizeHex,
  pickReadableInk,
  rgbToHex,
  rgbToHsv,
  wcagGrade,
} from './colorUtils';

describe('colorUtils', () => {
  it('validates and normalizes 3-digit and 6-digit hex strings', () => {
    assert.equal(isValidHex('#0b57d0'), true);
    assert.equal(isValidHex('#abc'), true);
    assert.equal(isValidHex('0b57d0'), false);
    assert.equal(isValidHex('#12345'), false);
    assert.equal(normalizeHex('abc'), '#AABBCC');
    assert.equal(normalizeHex('#0b57d0'), '#0B57D0');
    assert.equal(normalizeHex('not-a-hex'), null);
  });

  it('round-trips hex <-> RGB accurately', () => {
    const samples = ['#000000', '#FFFFFF', '#0B57D0', '#137333', '#C2591A', '#FEF08A'];
    for (const hex of samples) {
      const rgb = hexToRgb(hex);
      assert.ok(rgb, `Expected RGB for ${hex}`);
      assert.equal(rgbToHex(rgb), hex);
    }
    assert.deepEqual(hexToRgb('#0B57D0'), { r: 11, g: 87, b: 208 });
  });

  it('round-trips RGB <-> HSV cleanly within rounding tolerance', () => {
    const samples = [
      { r: 255, g: 0, b: 0 },
      { r: 11, g: 87, b: 208 },
      { r: 19, g: 115, b: 51 },
      { r: 194, g: 89, b: 26 },
      { r: 254, g: 240, b: 138 },
      { r: 64, g: 64, b: 64 },
    ];
    for (const rgb of samples) {
      const hsv = rgbToHsv(rgb);
      const back = hsvToRgb(hsv);
      assert.ok(Math.abs(back.r - rgb.r) <= 1, `r mismatch for ${JSON.stringify(rgb)}`);
      assert.ok(Math.abs(back.g - rgb.g) <= 1, `g mismatch for ${JSON.stringify(rgb)}`);
      assert.ok(Math.abs(back.b - rgb.b) <= 1, `b mismatch for ${JSON.stringify(rgb)}`);
    }
  });

  it('computes accurate WCAG contrast ratios and grades', () => {
    const bw = contrastRatio('#000000', '#FFFFFF');
    assert.ok(Math.abs(bw - 21) < 0.05);
    assert.equal(wcagGrade(bw), 'AAA');
    assert.equal(formatContrastRatio(bw), '21:1');

    const blueOnWhite = contrastRatio('#0B57D0', '#FFFFFF');
    assert.ok(blueOnWhite >= 4.5);
    assert.equal(wcagGrade(blueOnWhite), 'AA');

    const low = contrastRatio('#E2E8F0', '#FFFFFF');
    assert.equal(wcagGrade(low), 'Low');

    assert.equal(pickReadableInk('#0B57D0'), '#FFFFFF');
    assert.equal(pickReadableInk('#FEF08A'), '#0F172A');
  });
});
