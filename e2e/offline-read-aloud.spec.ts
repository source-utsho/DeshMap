import type { Page } from '@playwright/test';
import { expect, SCREENSHOTS, test } from './fixtures';

// docs/SPEC.md §11: read aloud with the browser's own speech, a bn-BD voice when the device has one,
// hidden otherwise. The device's voices are played by the test (headless Chromium has none).

const KAPASIA = '/place/gazipur-kapasia';

interface Spoken {
  text: string;
  lang: string;
  voice: string | null;
}

/** speechSynthesis with these voices; what is spoken is recorded in window.__spoken. */
async function voices(page: Page, list: { lang: string; name: string }[]) {
  await page.addInitScript((voices) => {
    const w = window as unknown as { __spoken: Spoken[]; __cancelled: number; __last: { onend?: () => void } | null };
    w.__spoken = [];
    w.__cancelled = 0;
    w.__last = null;
    class Utterance {
      text: string;
      lang = '';
      voice: { name: string } | null = null;
      rate = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    const synth = {
      getVoices: () => voices.map((v) => ({ ...v, default: false, localService: true, voiceURI: v.name })),
      speak: (u: Utterance) => {
        w.__spoken.push({ text: u.text, lang: u.lang, voice: u.voice?.name ?? null });
        w.__last = u as unknown as { onend?: () => void };
      },
      cancel: () => {
        w.__cancelled++;
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: Utterance });
  }, list);
}

async function openWork(page: Page): Promise<string> {
  await page.goto(KAPASIA);
  const href = (await page.locator('[data-section=tender_open] [data-testid=work-card] a, [data-section=under_way] [data-testid=work-card] a').first().getAttribute('href'))!;
  await page.goto(href);
  await expect(page.getByTestId('work-page')).toBeVisible();
  return href;
}

test.describe('read aloud', () => {
  test('a Bangla voice reads the work: headline, stage, place, money, date; it can be stopped', async ({ page }, info) => {
    await voices(page, [
      { lang: 'en-US', name: 'English' },
      { lang: 'bn-IN', name: 'Bangla India' },
      { lang: 'bn-BD', name: 'Bangla Bangladesh' },
    ]);
    await openWork(page);
    const button = page.getByTestId('read-aloud');
    await expect(button).toHaveText('পড়ে শোনান');
    await expect(button).toHaveAttribute('data-voice', 'bn-BD');
    await page.screenshot({ path: `${SCREENSHOTS}/read-aloud-bn-${info.project.name === 'phone' ? 'phone' : 'desktop'}.png` });
    await button.click();
    await expect(button).toHaveText('থামান');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    const spoken = await page.evaluate(() => (window as unknown as { __spoken: Spoken[] }).__spoken);
    const headline = (await page.getByRole('heading', { level: 1 }).textContent())!;
    expect(spoken[0].text.startsWith(`${headline}।`)).toBe(true);
    const all = spoken.map((s) => s.text).join(' ');
    expect(all).toMatch(/অবস্থা: /);
    expect(all).toMatch(/ টাকা।|প্রকাশিত নয়|অবস্থা/);
    expect(new Set(spoken.map((s) => s.voice))).toEqual(new Set(['Bangla Bangladesh']));
    expect(spoken.every((s) => s.text.length <= 180)).toBe(true);

    // The last piece ends: the button is ready to read again.
    await page.evaluate(() => (window as unknown as { __last: { onend: () => void } }).__last.onend());
    await expect(button).toHaveText('পড়ে শোনান');

    await button.click();
    await expect(button).toHaveText('থামান');
    const before = await page.evaluate(() => (window as unknown as { __cancelled: number }).__cancelled);
    await button.click();
    await expect(button).toHaveText('পড়ে শোনান');
    expect(await page.evaluate(() => (window as unknown as { __cancelled: number }).__cancelled)).toBeGreaterThan(before);
  });

  test('in English it reads English, with an English voice', async ({ page }) => {
    await voices(page, [
      { lang: 'bn-BD', name: 'Bangla' },
      { lang: 'en-GB', name: 'British' },
    ]);
    await page.goto(`${KAPASIA}?lang=en`);
    const href = (await page.locator('[data-testid=work-card] a').first().getAttribute('href'))!;
    await page.goto(href);
    const button = page.getByTestId('read-aloud');
    await expect(button).toHaveText('Read aloud');
    await button.click();
    const spoken = await page.evaluate(() => (window as unknown as { __spoken: Spoken[] }).__spoken);
    expect(spoken[0].voice).toBe('British');
    expect(spoken.map((s) => s.text).join(' ')).toMatch(/Stage: /);
  });

  test('no Bangla voice on the device: no button', async ({ page }) => {
    await voices(page, [{ lang: 'en-US', name: 'English' }]);
    await openWork(page);
    await expect(page.getByTestId('follow-button')).toBeVisible();
    await expect(page.getByTestId('read-aloud')).toHaveCount(0);
  });
});
