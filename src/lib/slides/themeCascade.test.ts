import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyElementOverridePatch,
  applyLayoutPreservingContent,
  buildThemeBundle,
  createSlideFromLayout,
  generateSmartDiagramElements,
  recomputeBundleTheme,
  resetElementToLayout,
  resolveElement,
  resolveSlideBackground,
  resolveSlideElements,
} from './themeCascade.ts';

describe('themeCascade (3-tier inheritance)', () => {
  it('propagates Master font, color token, background, and logo live to non-overridden slides', () => {
    const bundle = buildThemeBundle('editorial-light');
    const slide = createSlideFromLayout('title-body', bundle);
    const titleEl = slide.elements.find((e) => e.placeholderId === 'ph-tb-title');
    assert.ok(titleEl, 'title placeholder should exist');

    // Mutate Master font, accent token, background, and add logo
    const updated = recomputeBundleTheme({
      ...bundle,
      theme: {
        ...bundle.theme,
        colors: {
          ...bundle.theme.colors!,
          dark1: '#112233',
          accent1: '#AA3355',
        },
      },
      master: {
        ...bundle.master,
        background: '#FAF5EE',
        fontMajor: 'Lora',
        fontMinor: 'Georgia',
        footerText: 'Confidential Deck',
        logo: { src: 'data:image/png;base64,iVBORw0KGgo=', x: 20, y: 20, w: 60, h: 24 },
      },
    });

    assert.equal(resolveSlideBackground(slide, updated), '#FAF5EE');
    const resolvedTitle = resolveElement(titleEl, slide, updated);
    assert.equal(resolvedTitle.style.color, '#112233');
    assert.equal(resolvedTitle.style.fontFamily, 'Lora');

    const full = resolveSlideElements(slide, updated);
    assert.ok(full.masterElements.some((m) => m.id === '__master_logo__'));
    assert.ok(full.masterElements.some((m) => m.id === '__master_footer__' && m.text === 'Confidential Deck'));
  });

  it('tracks explicit overrides on placeholders and restores inheritance on reset', () => {
    const bundle = buildThemeBundle('editorial-light');
    const slide = createSlideFromLayout('title-body', bundle);
    const titleEl = slide.elements.find((e) => e.placeholderId === 'ph-tb-title')!;

    const overridden = applyElementOverridePatch(titleEl, {
      x: 120,
      style: { color: '#FF0000' },
    });
    assert.ok(overridden.overriddenFields?.includes('x'));
    assert.ok(overridden.overriddenFields?.includes('style.color'));

    const resolvedOverridden = resolveElement(overridden, slide, bundle);
    assert.equal(resolvedOverridden.x, 120);
    assert.equal(resolvedOverridden.style.color, '#FF0000');

    const reset = resetElementToLayout(overridden);
    assert.deepEqual(reset.overriddenFields, []);
    const resolvedReset = resolveElement(reset, slide, bundle);
    assert.equal(resolvedReset.x, 56);
    assert.equal(resolvedReset.style.color, bundle.theme.colors!.dark1);
  });

  it('preserves user title, body text, and non-placeholder objects when applying a new layout', () => {
    const bundle = buildThemeBundle('editorial-light');
    const slide = createSlideFromLayout('title-body', bundle);
    slide.elements[0] = { ...slide.elements[0], text: 'My Custom Heading' };
    slide.elements[1] = { ...slide.elements[1], text: 'My Custom Body' };
    slide.elements.push({
      id: 'img-1',
      type: 'image',
      src: 'https://example.com/photo.png',
      x: 100,
      y: 100,
      w: 200,
      h: 150,
      rotation: 0,
      z: 9,
      style: {},
    });

    const next = applyLayoutPreservingContent(slide, 'two-col', bundle);
    assert.equal(next.layoutId, 'layout-two-col');
    assert.ok(next.elements.some((e) => e.text === 'My Custom Heading'));
    assert.ok(next.elements.some((e) => e.text === 'My Custom Body'));
    assert.ok(next.elements.some((e) => e.id === 'img-1'));
  });

  it('generates grouped Smart Diagrams for timeline, process, hierarchy, and cycle', () => {
    const bundle = buildThemeBundle('editorial-light');
    const items = [
      { id: '1', title: 'Discover', subtitle: 'Research' },
      { id: '2', title: 'Design', subtitle: 'Prototype' },
      { id: '3', title: 'Deliver', subtitle: 'Ship' },
    ];
    for (const kind of ['timeline', 'process', 'hierarchy', 'cycle'] as const) {
      const els = generateSmartDiagramElements({ kind, items, accentToken: 'accent1', bundle });
      assert.ok(els.length >= 6, `${kind} should emit multiple grouped elements`);
      const groupId = els[0].groupId;
      assert.ok(groupId, `${kind} elements should share a groupId`);
      assert.ok(els.every((e) => e.groupId === groupId));
      if (kind !== 'timeline') {
        assert.ok(els.some((e) => e.type === 'connector'), `${kind} should use magnetic connectors`);
      }
    }
  });
});
