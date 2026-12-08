import { expect, mapIdle, mapReady, SCREENSHOTS, test } from './fixtures';

// Bangla conjuncts are the hard part of drawing a Bangla map: ট্ট and গ্র in চট্টগ্রাম, ব্র and হ্ম in
// ব্রাহ্মণবাড়িয়া, ঞ্জ in কিশোরগঞ্জ, ক্ষ্ম in লক্ষ্মীপুর. MapLibre draws them right only when it hands whole
// grapheme clusters to the browser's text engine with the right font loaded. This test checks the
// mechanism and saves a picture of each word on the map above the same word as HTML text.
const WORDS: { word: string; conjuncts: string[]; centre: [number, number]; zoom: number }[] = [
  { word: 'চট্টগ্রাম', conjuncts: ['ট্ট', 'গ্রা'], centre: [91.83, 22.34], zoom: 9.2 },
  { word: 'ব্রাহ্মণবাড়িয়া', conjuncts: ['ব্রা', 'হ্ম'], centre: [91.11, 23.96], zoom: 10.2 },
  { word: 'কিশোরগঞ্জ', conjuncts: ['ঞ্জ'], centre: [90.78, 24.43], zoom: 10.2 },
  { word: 'লক্ষ্মীপুর', conjuncts: ['ক্ষ্মী'], centre: [90.84, 22.94], zoom: 10.2 },
];

test.describe('Bangla map labels', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 1024, 'one set of pictures is enough');

  test('conjuncts are drawn as whole clusters with the page’s Bangla font', async ({ page }) => {
    test.slow();
    await page.goto('/');
    await mapReady(page);

    // The Bangla font the page loaded is the one the map draws with.
    const family = await page.evaluate(() => {
      const stack = window.__deshmap!.getMap().getLayoutProperty('places_locality', 'text-font') as string[];
      return stack[stack.length - 1];
    });
    expect(await page.evaluate((name) => document.fonts.check(`16px "${name}"`, 'ক্ষ'), family)).toBe(true);

    // Only the map and the reference word are wanted in the pictures.
    await page.addStyleTag({ content: '.dm-sheet,.dm-float-top,.dm-float-bottom,.dm-attribution{display:none!important}' });

    for (const [index, { word, conjuncts, centre, zoom }] of WORDS.entries()) {
      await page.evaluate(
        ([c, z]) => {
          const map = window.__deshmap!.getMap();
          map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
          map.jumpTo({ center: c as [number, number], zoom: z as number });
        },
        [centre, zoom] as const,
      );
      await mapIdle(page);

      const state = await page.evaluate(() => {
        const map = window.__deshmap!.getMap();
        const names = map.queryRenderedFeatures({ layers: ['places_locality'] }).map((f) => String(f.properties.name).normalize('NFC'));
        // MapLibre's glyph cache, keyed by what was drawn as one shape. Internal, and deliberately
        // looked at: if an upgrade went back to one codepoint at a time, conjuncts would fall apart.
        const entries = (map.style as unknown as { glyphManager: { entries: Record<string, { glyphs: Record<string, Record<string, unknown>> }> } }).glyphManager.entries;
        const clusters = Object.values(entries).flatMap((entry) => Object.keys(entry.glyphs.default ?? {}));
        return { names, clusters };
      });
      expect(state.names, word).toContain(word.normalize('NFC'));
      for (const conjunct of conjuncts) expect(state.clusters, `${word}: ${conjunct}`).toContain(conjunct);

      await page.evaluate((text) => {
        document.getElementById('label-reference')?.remove();
        const reference = document.createElement('div');
        reference.id = 'label-reference';
        reference.lang = 'bn';
        reference.style.cssText =
          'position:fixed;left:0;right:0;bottom:0;z-index:99;background:#f6f3ea;border-top:1px solid #8d8371;padding:8px 12px;font:500 20px var(--font-latin),var(--font-bn);color:#2a3832;text-align:center';
        reference.textContent = `${text}  ← HTML`;
        document.body.appendChild(reference);
      }, word);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SCREENSHOTS}/map-label-${index + 1}.png` });
    }
  });
});
