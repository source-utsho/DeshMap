import { backupHealth, lastGoodBackup } from '../src/lib/backup/status';
import { adminSignIn, cleanUp, closeE2eDb, testIp } from '../src/lib/contrib/testing/e2e';
import { formatCount, formatDateTime } from '../src/lib/format';
import { expect, SCREENSHOTS, test } from './fixtures';

// The age of the last good backup under the /admin queue (docs/ARCHITECTURE.md "Backups and
// restore"). The server and this test read the same backup folder (DESHMAP_BACKUP_DIR or
// ~/backups/deshmap), read-only, so the test expects whatever state that folder is in.

const LANGS = ['bn', 'en'] as const;
const moderators: string[] = [];

test.afterAll(async () => {
  await cleanUp({ moderators });
  await closeE2eDb();
});

for (const lang of LANGS) {
  test(`a moderator sees the age of the last good backup (${lang})`, async ({ page, context, baseURL }, info) => {
    await context.addCookies([{ name: 'lang', value: lang, url: baseURL! }, ...(lang === 'en' ? [{ name: 'theme', value: 'dark', url: baseURL! }] : [])]);
    await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });

    // Signed out, nothing of it is shown.
    await page.goto('/admin');
    await expect(page.getByTestId('admin-backup')).toHaveCount(0);

    moderators.push(await adminSignIn(context.request, baseURL!, `e2e-mod-backup-${Math.random().toString(36).slice(2, 7)}`));
    const health = backupHealth(await lastGoodBackup(), new Date());
    await page.goto('/admin');
    const card = page.getByTestId('admin-backup');
    await expect(card).toHaveAttribute('data-state', health.state);
    const bn = lang === 'bn';
    if (health.state === 'missing') {
      await expect(card.getByRole('alert')).toContainText(bn ? 'কোনো ভালো ব্যাকআপ পাওয়া যায়নি' : 'No good backup was found');
    } else {
      await expect(card).toContainText(formatDateTime(health.backup.finishedAt, lang));
      if (health.state === 'stale') await expect(card.getByRole('alert')).toContainText(bn ? 'ব্যাকআপের লগ দেখুন' : 'look at the backup log');
      else await expect(card).toContainText(bn ? 'শেষ ভালো ব্যাকআপ' : 'Last good backup');
      if (health.backup.files !== null) await expect(card).toContainText(formatCount(health.backup.files, lang));
    }
    // It fits the phone: no sideways scroll.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}/admin-backup-${info.project.name}-${lang}.png` });
  });
}
