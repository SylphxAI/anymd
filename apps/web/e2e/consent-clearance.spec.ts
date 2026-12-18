import { locales } from '../src/lib/locale-registry';
import { expect, test } from '@playwright/test';

for (const path of locales.map(lang => (lang === 'en' ? '' : '/' + lang) + '/studio')) {
  test(path + ' fresh consent leaves Studio and Pro reachable', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    async function check(selector: string) {
      await expect(page.locator('.cookie-actions button').first()).toBeEnabled();
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator(selector).first()).toBeVisible();
      const misses = await page.locator(selector).evaluateAll(controls => {
        const limit = document.querySelector('.cookie-panel')!.getBoundingClientRect().top;
        return controls.filter(control => {
          const { x, width, top, bottom } = control.getBoundingClientRect();
          const hit = document.elementFromPoint(x + width / 2, bottom - 3);
          return top < 0 || bottom > limit || !control.contains(hit);
        }).map(control => control.textContent);
      });
      expect(misses).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.route('**/cdn-cgi/trace', route => route.fulfill({ body: 'loc=DE' }));
    await page.goto(path);
    await expect(page.locator('.cite-preview-intro a')).toBeVisible();
    await check('.studio-controls button, .cite-preview-intro a');
    // Simulate longer translations without changing consent.
    await page.locator('.cookie-panel p').first().evaluate(copy => {
      copy.prepend('Optionale Analyse und personalisierte Werbung. ');
    });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await check('.studio-controls button, .cite-preview-intro a');
    expect(errors).toEqual([]);
  });
}
