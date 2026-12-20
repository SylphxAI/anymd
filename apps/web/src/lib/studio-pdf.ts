import type { SourceUnit } from './studio-quote';

export function pdfCoverage(units: SourceUnit[]) {
  const failed: number[] = [];
  const missing: string[] = [];
  let exportable = false;
  units.forEach(({ status, text, label }, index) => {
    if (status === 'extraction_error') failed.push(index + 1);
    else if (status === 'empty' || !text.trim()) missing.push(label);
    else exportable = true;
  });
  return { pages: units.length, failed, missing, exportable };
}
