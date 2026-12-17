import postgres from 'postgres';
import { expect, SCREENSHOTS, test } from './fixtures';

// The place a work's title names, shown as a possibility (card PH, docs/DESIGN.md "The place hint").
// Works are found in the table the server reads (DESHMAP_HINT_TABLE: pub_next.place_hint before the
// first nightly swap that builds it, else pub.place_hint), so the test survives a rebuild.

const TABLE = process.env.DESHMAP_HINT_TABLE === 'pub_next.place_hint' ? 'pub_next.place_hint' : 'pub.place_hint';

async function findWork(source: 'osm' | 'lged_edu'): Promise<{ work: string; name: string } | null> {
  if (!process.env.DATABASE_URL) return null;
  const db = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    const [r] = await db<{ work: string; name: string }[]>`
      select h.work_id as work, h.name from ${db(TABLE)} h
        join pub.work w on w.anchor_record_id = h.work_id and w.best_precision in (3, 4)
        join pub.place p on p.place_id = w.upazila_id
       where h.source = ${source} and h.n_places = 1 and h.part = 0 and h.n_parts = 1
         and (${source} <> 'osm' or st_contains(p.geom, h.geom))
       order by w.best_precision, h.work_id limit 1`;
    return r ?? null;
  } catch {
    return null;
  } finally {
    await db.end();
  }
}

test.describe('place hint', () => {
  test('the title’s place is named, and drawn on request as a place, not as the work', async ({ page }, info) => {
    const found = await findWork('osm');
    test.skip(!found, `no work with a hint in ${TABLE}`);
    const lang = info.project.name === 'phone' ? 'bn' : 'en';
    await page.goto(`/w/${found!.work}?lang=${lang}`);
    const map = page.getByTestId('minimap');
    const precision = await map.getAttribute('data-precision');
    expect(['3', '4']).toContain(precision);

    const hint = page.getByTestId('place-hint');
    await expect(hint).toBeVisible();
    await expect(hint.getByTestId('place-hint-place')).toHaveCount(1);
    await expect(hint).toContainText(lang === 'bn' ? 'যাচাই করেনি' : 'Nobody has checked');
    await expect(hint).not.toContainText(/candidate|tier|gazetteer/i);
    await expect(map.getByTestId('minimap-place-mark')).toHaveCount(0);

    await hint.getByTestId('place-hint-show').click();
    await expect(page).toHaveURL(/[?&]place=osm/);
    const mark = page.getByTestId('minimap').getByTestId('minimap-place-mark');
    await expect(mark).toBeVisible();
    // The work did not move: same shading and badge, still no pin.
    await expect(page.getByTestId('minimap')).toHaveAttribute('data-precision', precision!);
    await expect(page.getByTestId('minimap').locator('[data-pin]')).toHaveCount(0);
    await expect(page.getByTestId('minimap-place-credit')).toContainText('OpenStreetMap');
    await expect(page.getByTestId('place-hint-hide')).toBeVisible();
    await page.locator('section:has(#where-h)').screenshot({ path: `${SCREENSHOTS}/place-hint-${info.project.name}-${lang}.png` });

    // An id from before a reload of the lists shows no mark and no error.
    await page.goto(`/w/${found!.work}?lang=${lang}&place=deshmap_pin:T-1-9`);
    await expect(page.getByTestId('place-hint')).toBeVisible();
    await expect(page.getByTestId('minimap-place-mark')).toHaveCount(0);
  });

  test('a place from the LGED survey is named but never drawn', async ({ page }, info) => {
    test.skip(info.project.name === 'phone', 'one is enough');
    const found = await findWork('lged_edu');
    test.skip(!found, `no LGED hint in ${TABLE}`);
    await page.goto(`/w/${found!.work}?lang=en`);
    const place = page.getByTestId('place-hint-place');
    await expect(place).toHaveAttribute('data-source', 'lged_edu');
    await expect(place).toContainText('Its position is not shown yet');
    await expect(page.getByTestId('place-hint-show')).toHaveCount(0);
  });
});
