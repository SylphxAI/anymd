import { expect, test } from '@playwright/test';

for (const prefix of ['', '/zh-TW']) {
  test(prefix + ' local export to Pro pricing', async ({page, context}) => {
    await page.route('**/cdn-cgi/trace', route => route.fulfill({body:'loc=DE\n'}));
    await context.grantPermissions(['clipboard-write', 'clipboard-read']);
    await page.goto(prefix || '/');
    await page.getByRole('button', {name:prefix ? '拒絕選用項目' : 'Reject optional'}).click();
    await page.locator('.home-conversion-demo a[href$="studio?sample=pdf"]').first().click();
    const copy = page.locator('.studio-export button').first();
    await expect(page.locator('.studio-code')).toContainText('Quarterly Field Report');
    await copy.click();
    const next = page.locator('.studio-next');
    await expect(next).toHaveCount(0);
    const file = page.locator('.studio input[type=file]');
    await file.setInputFiles('public/samples/sample.pdf');
    await expect(page.locator('.studio-code')).toContainText('Quarterly Field Report');
    await copy.click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('Quarterly Field Report');
    const pricing = next.getByRole('link');
    await expect(pricing).toBeInViewport({ratio:1});
    await expect(pricing).toHaveAttribute('href', prefix + '/pricing');
    await file.setInputFiles({name:'notes.txt', mimeType:'text/plain', buffer:Buffer.from('New local text')});
    await expect(page.locator('.studio-code')).toContainText('New local text');
    await expect(next).toHaveCount(0);
    const download = page.waitForEvent('download');
    await page.locator('.studio-export button').last().click();
    expect((await download).suggestedFilename()).toContain('.md');
    await expect(pricing).toBeInViewport({ratio:1});
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await pricing.click();
    await expect(page.locator('.pro-buy')).toBeVisible();
  });
}

for (const prefix of ['', '/zh-TW']) {
  test(prefix + ' blocked clipboard selects the exact Markdown, not the rendered preview', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {value: {writeText: async () => { throw new DOMException('Denied', 'NotAllowedError'); }}});
    });
    await page.goto(prefix + '/studio');
    await expect(page.locator('.studio-controls button').first()).toBeEnabled();
    await page.locator('.studio input[type=file]').setInputFiles({
      name: '報表.md', mimeType: 'text/markdown', buffer: Buffer.from('# 報表\n\n**Quarterly** report'),
    });
    const code = page.locator('.studio-code');
    await expect(code).toContainText('Quarterly');
    const markdown = await code.textContent();
    await page.locator('.studio-view button').last().click();
    await expect(page.locator('.studio-preview')).toContainText('Quarterly');
    await page.locator('.studio-export button').first().click();
    await expect(code).toBeFocused();
    if (page.viewportSize()!.width === 390) {
      const heights = await page.locator('.studio-output-actions button').evaluateAll(buttons =>
        buttons.map(button => button.getBoundingClientRect().height));
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
    }
    // Selection.toString() serializes rendered text and drops the final newline.
    expect(await page.evaluate(() => getSelection()?.getRangeAt(0).toString())).toBe(markdown);
    await expect(page.locator('.studio-next')).toHaveCount(0);
  });
}
