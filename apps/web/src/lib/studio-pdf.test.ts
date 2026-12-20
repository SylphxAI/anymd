import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pdfCoverage } from './studio-pdf';

const failed = { label: 'page 2', text: '<!-- diagnostic -->', status: 'extraction_error' as const };

test('failed pages cannot enable export even with diagnostic text', () => {
  assert.equal(pdfCoverage([failed, failed]).exportable, false);
  assert.equal(pdfCoverage([failed, { label: 'scan', text: '', status: 'empty' }]).exportable, false);
});

test('partial conversion reports failures separately from empty pages', () => {
  const page = { label: 'page 1', text: 'Hello', status: 'ok' as const };
  assert.deepEqual(pdfCoverage([page, failed, page, { label: 'page 4', text: '', status: 'empty' }]),
    { pages: 4, missing: ['page 4'], failed: [2], exportable: true });
});
