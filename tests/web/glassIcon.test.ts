import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { brand } from '../../src/brand/brand';
import { faviconSvg, GLASS, glassIconHtml, glassIconSvg, iconHtml, loadMark, previewHtml, type GlassStrength } from '../../scripts/brand/pure';

const strengths: GlassStrength[] = ['subtle', 'medium', 'strong', 'crisp'];

describe('glass apple-touch icon', () => {
  for (const s of strengths) {
    describe(s, () => {
      const svg = glassIconSvg(brand, 1024, s);
      it('is an opaque full-bleed tile', () => {
        expect(svg).toContain('width="1024"');
        expect(svg).toContain('height="1024"');
        expect(svg).toContain('viewBox="0 0 64 64"');
        const body = svg.replace(/<defs>[\s\S]*?<\/defs>/, '');
        const first = body.match(/<rect\b[^>]*>/)![0];
        expect(first).toContain('width="64" height="64"');
        expect(first).not.toMatch(/rx="(?!0")/);
        expect(first).not.toMatch(/opacity/);
        expect(first).not.toContain('stroke');
        // the first painted element is that rect (nothing painted before it)
        expect(body.search(/<(rect|path|circle|g)\b/)).toBe(body.indexOf(first));
      });
      it('uses the brand colours', () => {
        const g = GLASS[s];
        expect(svg).toContain(g.dropTop);
        expect(svg).toContain(g.dropBottom);
        expect(svg).toContain(brand.colours.markDrop);
        const p = loadMark().paths('full');
        expect(svg).toContain(`d="${p.line}"`);
        expect(svg).toContain(`d="${p.drop}"`);
      });
      it('has rim light, gradients and a shadow filter', () => {
        expect(svg).toContain('<linearGradient');
        expect(svg).toContain('<clipPath');
        expect(svg).toContain('<filter');
        expect(svg).toContain('feGaussianBlur');
        expect(svg).toMatch(/<g clip-path="url\(#[^)]+\)">[\s\S]*?stroke="#fff"/);
      });
      it('has no glow, bevel or tile-edge stroke', () => {
        for (const bad of ['feSpecularLighting', 'feDiffuseLighting', 'feMorphology']) expect(svg).not.toContain(bad);
        const rect = svg.replace(/<defs>[\s\S]*?<\/defs>/, '').match(/<rect\b[^>]*>/)![0];
        expect(rect).not.toContain('stroke');
      });
      it('html wraps the svg like iconHtml', () => {
        const html = glassIconHtml(brand, 1024, s);
        expect(html.startsWith('<body style="margin:0">')).toBe(true);
        expect(html.endsWith('</body>')).toBe(true);
        expect(html).toContain('<linearGradient');
      });
    });
  }
  it('ids are unique per call', () => {
    const ids = (x: string) => [...x.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    const a = ids(glassIconSvg(brand, 64, 'medium', 'a'));
    const b = ids(glassIconSvg(brand, 64, 'medium', 'b'));
    expect(a.length).toBeGreaterThan(0);
    expect(a.filter((i) => b.includes(i))).toEqual([]);
    expect(new Set(a).size).toBe(a.length);
  });
  it('flat icons contain no glass markup', () => {
    for (const out of [iconHtml(brand, 512, 0.66), faviconSvg(brand), previewHtml(brand)]) {
      expect(out).not.toContain('linearGradient');
      expect(out).not.toContain('feGaussianBlur');
      expect(out).not.toContain('clipPath');
    }
  });
  it('strengths increase', () => {
    expect(GLASS.subtle.rimOpacity).toBeLessThan(GLASS.medium.rimOpacity);
    expect(GLASS.medium.rimOpacity).toBeLessThan(GLASS.strong.rimOpacity);
    expect(GLASS.subtle.shadowOpacity).toBeLessThan(GLASS.medium.shadowOpacity);
    expect(GLASS.medium.shadowOpacity).toBeLessThan(GLASS.strong.shadowOpacity);
  });
  it('existing strengths unchanged (byte-identical to pre-crisp output)', () => {
    const sha = (x: string) => createHash('sha256').update(x).digest('hex');
    expect(sha(glassIconSvg(brand, 1024, 'subtle'))).toBe('d38c1a78d3df2616057e0f958e7fb351e7515a6f5345b1b89f1f72f38eb82f60');
    expect(sha(glassIconSvg(brand, 1024, 'medium'))).toBe('e05e9a914bc34e8040f3d7f6f2928f5bea5720c31b3d7fd2a28f716b8fcbd3e3');
    expect(sha(glassIconSvg(brand, 1024, 'strong'))).toBe('0837b4994e0db363422b84b13d1c91c69a8ae91c912dca03fff3acaf58c7cc3a');
  });
  describe('crisp', () => {
    const svg = glassIconSvg(brand, 1024, 'crisp', 'c');
    it('has a sharp rim', () => {
      expect(GLASS.crisp.rimMode).toBe('crisp');
      const m = svg.match(/<g id="c-rim"[^>]*>[\s\S]*?<\/g>/)![0];
      expect(m).not.toContain('filter=');
      const sw = Number(m.match(/stroke-width="([\d.]+)"/)![1]);
      expect(sw).toBeLessThanOrEqual(1.2);
      const grad = svg.match(/<linearGradient id="c-rimv"[\s\S]*?<\/linearGradient>/)![0];
      const stops = [...grad.matchAll(/offset="([\d.]+)" stop-color="#fff" stop-opacity="([\d.]+)"/g)].map((x) => [Number(x[1]), Number(x[2])]);
      expect(stops.find((s) => s[0] === 0)![1]).toBeGreaterThan(0.9);
      expect(stops.find((s) => s[0] === 1)![1]).toBeGreaterThan(0.5);
      expect(stops.some((s) => s[0] >= 0.3 && s[0] <= 0.7 && s[1] === 0)).toBe(true);
    });
    it('draws a tile-edge rim inside the tile, outside the mark group', () => {
      const groupEnd = svg.lastIndexOf('</g>');
      const groupStart = svg.indexOf('<g transform="translate');
      expect(groupStart).toBeGreaterThan(-1);
      const rimIdx = svg.search(/<rect\b[^>]*stroke="#fff"[^>]*>/);
      expect(rimIdx).toBeGreaterThan(groupEnd);
      const rect = svg.slice(rimIdx).match(/<rect\b[^>]*>/)![0];
      expect(Number(rect.match(/ x="([\d.]+)"/)![1])).toBeGreaterThanOrEqual(0.5);
    });
    it('output is byte-identical to the pre-refactor crisp render', () => {
      const sha = (x: string) => createHash('sha256').update(x).digest('hex');
      expect(sha(glassIconSvg(brand, 1024, 'crisp'))).toBe('fb3938506f906d77209521968ae7e03fc6d6036be85325d20b926f568cf84e5c');
    });
    it('shadows are tight', () => {
      expect(GLASS.crisp.shadowBlur).toBeLessThanOrEqual(0.5);
      expect(GLASS.crisp.shadowBlur).toBeLessThan(GLASS.medium.shadowBlur);
    });
  });
});
