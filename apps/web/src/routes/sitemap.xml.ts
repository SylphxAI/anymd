import { sitemapResponse } from '@sylphx/solid-web/crawl';
import { canonicalDocPath } from '@/lib/doc-paths';
import { indexableDocuments } from '@/lib/docs-source';
import { canonicalOrigin } from '@/lib/app-origin';
import { locales, localizedPath } from '@/lib/marketing-locale';

export function GET() {
  const paths = new Set(['/', '/studio', '/pricing', '/docs', '/tasks', '/vs/markdownify-mcp', ...indexableDocuments.map(canonicalDocPath)]);
  const localized = new Set([...paths].flatMap(path => locales.map(locale => localizedPath(path, locale))));
  return sitemapResponse([...localized].sort().map(path => ({ url: canonicalOrigin + path })));
}
