import postgres from 'postgres';
import { expect, SCREENSHOTS, test } from './fixtures';
import type { Page } from '@playwright/test';

// "What this means" on the work page (docs/AI.md): a machine-written plain title and three lines,
// labelled as such, with the official wording beside it; nothing when a work has no text, and the
// visit puts the work in the queue. Needs the settings loaded (DATABASE_URL): the tests read and
// clean up the app tables of the database the dev server uses.
//
// C-485289 is a finished bridge in Kapasia (2023) whose text was written by the session path
// (docs/AI.md "Demonstration"). Should its facts change in a rebuild, the stored text no longer
// matches; the test then stores the same text for the new facts under the model "e2e-fixture"
// (removed by the next run after 15 minutes).

const WORK = 'C-485289';
const TEXT = {
  title_bn: 'কাপাসিয়া-মনোহরদী সড়কে আরসিসি গার্ডার সেতু নির্মাণ',
  title_en: 'RCC girder bridge on the Kapasia-Monohordi road',
  summary_bn: [
    'গাজীপুরের কাপাসিয়া উপজেলায় কাপাসিয়া জিসি (করিম মিল বাজার)-মনোহরদী সড়কের ৬০০০ মিটারে ৩০.৪০ মিটারের সেতুটি বড় করে ৫০.০৬ মিটার লম্বা আরসিসি গার্ডার সেতু বানানো হয়েছে।',
    'টাকা দিয়েছে স্থানীয় সরকার প্রকৌশল অধিদপ্তর (এলজিইডি), সরকারি টাকা আর World Bank-এর ঋণ বা অনুদানে; চুক্তির মূল্য প্রায় ৩.৪ কোটি টাকা, আনুমানিক খরচ ছিল প্রায় ৩.৭ কোটি টাকা।',
    'কাজটি করেছে M/S Bhati Bangla Enterprise; কাজ শেষ হয়েছে ২০ জুন ২০২৩।',
  ],
  summary_en: [
    'The 30.40 m RCC girder bridge on the Kapasia GC (Korim Mill Bazer)-Monohordi UZHQ road, at 6000 m, was expanded by building a 50.06 m long RCC girder bridge in Kapasia Upazila, Gazipur.',
    'The Local Government Engineering Department (LGED) paid with government money and World Bank aid or grant; the contract value is about Tk 3.4 crore, the estimated cost about Tk 3.7 crore.',
    'M/S Bhati Bangla Enterprise did the work; it was finished on 20 June 2023.',
  ],
};

const DATABASE_URL = process.env.DATABASE_URL;
const nfc = (s: string | null) => (s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();

// One client per worker run of this file: with fully parallel tests a worker runs beforeAll and
// afterAll around each test it takes, so the client cannot outlive one afterAll.
let db: postgres.Sql | null = null;
test.beforeAll(async () => {
  if (!DATABASE_URL) return;
  db = postgres(DATABASE_URL, { max: 2, onnotice: () => {} });
  await db`delete from app.ai_text where model = 'e2e-fixture' and created_at < now() - interval '15 minutes'`;
});
test.afterAll(async () => {
  await db?.end();
  db = null;
});

/** Opens the work; when its stored text no longer matches its facts, stores it for the facts of now. */
async function openWithText(page: Page, lang: 'bn' | 'en'): Promise<void> {
  await page.goto(`/w/${WORK}?lang=${lang}`);
  const pending = page.getByTestId('ai-pending');
  if ((await pending.count()) === 0) return;
  const hash = await pending.getAttribute('data-source-hash');
  await db!`
    insert into app.ai_text (record_id, source_hash, title_bn, title_en, summary_bn, summary_en, model, origin, prompt_version)
    values (${WORK}, ${hash!}, ${TEXT.title_bn}, ${TEXT.title_en}, ${TEXT.summary_bn.join('\n')}, ${TEXT.summary_en.join('\n')}, 'e2e-fixture', 'session', 'dm-ai-1')
    on conflict do nothing`;
  await page.reload();
}

async function shoot(page: Page, name: string): Promise<void> {
  const block = page.getByTestId('ai-explanation');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    // The block's heading just below the sticky bar.
    await block.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 72));
    await page.screenshot({ path: `${SCREENSHOTS}/${name}-${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test.describe('what this means', () => {
  test.skip(!DATABASE_URL, 'needs DATABASE_URL (load the settings before the e2e tests)');

  test('shows the plain Bangla explanation, labelled machine-written, with the official wording beside it', async ({ page }, info) => {
    await openWithText(page, 'bn');
    const block = page.getByTestId('ai-explanation');
    await expect(block).toBeVisible();
    await expect(block.getByRole('heading', { level: 2 })).toHaveText('এর মানে কী');
    await expect(page.getByTestId('ai-machine-label')).toHaveText('যন্ত্রে লেখা');
    expect(nfc(await page.getByTestId('ai-title').textContent())).toBe(nfc(TEXT.title_bn));

    const lines = page.getByTestId('ai-lines').locator('li');
    await expect(lines).toHaveCount(3);
    // Screen readers hear what each line is about.
    await expect(lines.nth(0).locator('.sr-only')).toHaveText('কী কাজ, কোথায়:');
    expect(nfc(await lines.nth(2).textContent())).toContain(nfc('কাজ শেষ হয়েছে ২০ জুন ২০২৩'));

    const original = page.getByTestId('ai-original');
    await expect(original).toContainText('সরকারি পাতায় যা লেখা · ইংরেজিতে');
    await expect(original.locator('p[lang=en]')).toContainText('Capacity Expansion of 30.40m RCC Girder Bridge');

    // Beside the text on a wide screen; below it on a phone.
    const text = (await page.getByTestId('ai-lines').boundingBox())!;
    const orig = (await original.boundingBox())!;
    if (info.project.name === 'desktop') {
      expect(orig.x).toBeGreaterThan(text.x + text.width - 1);
    } else {
      expect(orig.y).toBeGreaterThan(text.y + text.height - 1);
      expect(orig.width).toBeGreaterThan(300);
    }

    // How it was written: one tap (or Enter) away.
    const how = block.locator('summary');
    await expect(how).toHaveText('কীভাবে লেখা হলো');
    expect((await how.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await how.focus();
    await page.keyboard.press('Enter');
    await expect(block.getByText('সরকারি পাতায় প্রকাশিত তথ্য থেকে সহজ ভাষায় লিখেছে', { exact: false })).toBeVisible();
    await expect(page.getByTestId('ai-written')).toContainText('মডেল');
    await expect(block.getByRole('link', { name: 'সরকারি রেকর্ড দেখুন' })).toHaveAttribute('href', '#records');

    // Nothing on the page spills sideways at 360 px.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await how.click();
    await shoot(page, `ai-${info.project.name}-bn`);
  });

  test('is a complete English version in English', async ({ page }, info) => {
    await openWithText(page, 'en');
    const block = page.getByTestId('ai-explanation');
    await expect(block.getByRole('heading', { level: 2 })).toHaveText('What this means');
    await expect(page.getByTestId('ai-machine-label')).toHaveText('Machine-written');
    await expect(page.getByTestId('ai-title')).toHaveText(TEXT.title_en);
    await expect(page.getByTestId('ai-lines').locator('li').nth(1)).toContainText('the contract value is about Tk 3.4 crore');
    await expect(page.getByTestId('ai-lines')).not.toContainText(/[ঀ-৿]/);
    // The official wording is English already: no "in English" note.
    await expect(page.getByTestId('ai-original').locator('p').first()).toHaveText('As published on the official page');
    await expect(block.locator('summary')).toHaveText('How this was written');
    await shoot(page, `ai-${info.project.name}-en`);
  });

  test('a work without a text shows nothing, and the visit asks for one', async ({ page }, info) => {
    // An open tender with no text, a different one for each project (they run side by side).
    const rows = await db!<{ anchor_record_id: string }[]>`
      select w.anchor_record_id from pub.work w
       where w.stage = 'tender_open'
         and not exists (select 1 from app.ai_text t where t.record_id = w.anchor_record_id)
         and not exists (select 1 from app.ai_request r where r.record_id = w.anchor_record_id)
       order by w.stage_at nulls last, w.work_id
       limit 2`;
    const id = rows[info.project.name === 'desktop' ? 1 : 0]?.anchor_record_id;
    test.skip(!id, 'no open tender without a text');
    try {
      await page.goto(`/w/${id}`);
      await expect(page.getByTestId('work-page')).toBeVisible();
      await expect(page.getByTestId('ai-explanation')).toHaveCount(0);
      await expect(page.getByTestId('ai-pending')).toHaveAttribute('data-source-hash', /^[0-9a-f]{32}$/);
      await expect
        .poll(async () => (await db!`select views from app.ai_request where record_id = ${id!}`)[0]?.views ?? 0, { timeout: 20_000 })
        .toBeGreaterThanOrEqual(1);
    } finally {
      await db!`delete from app.ai_request where record_id = ${id!}`;
    }
  });
});
