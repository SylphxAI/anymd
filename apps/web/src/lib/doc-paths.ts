// Redirects need paths, not the Markdown parser or every article body.
const prefix = '../../../../docs/';
const guides = new Set(Object.keys(import.meta.glob('../../../../docs/guide/*.md', { query: '?raw' }))
  .map(name => name.slice(prefix.length, -3)));

export function canonicalDocPath(slug: string): string {
  if (slug === 'guide/getting-started') return '/docs';
  if (slug === 'vs/index') return '/vs';
  if (slug === 'legal/privacy') return '/privacy';
  return slug.startsWith('guide/') ? '/docs/' + slug.slice('guide/'.length) : '/' + slug;
}

// The old docs site served guides at /guide/<slug>. Map only guides that exist;
// any other /guide path keeps its 404.
export function guideAliasTarget(pathname: string): string | null {
  const slug = /^\/guide\/([a-z0-9-]+)\/?$/.exec(pathname)?.[1];
  return slug && guides.has('guide/' + slug) ? canonicalDocPath('guide/' + slug) : null;
}
