import { useLocation, useParams } from '@solidjs/router';
import { Match, Switch } from 'solid-js';
import { Doc } from '@/lib/docs';
import { basePath, localeFromPath } from '@/lib/locale-registry';
import Home from './index';
import Pricing from './pricing';
import Studio from './studio';
import SignIn from './sign-in';

// Keep existing unprefixed article URLs and explicit legacy redirects intact.
export default function Article() {
  const params = useParams();
  const route = useLocation();
  const page = () => localeFromPath(route.pathname) !== 'en' ? basePath(route.pathname) : '';
  return <Switch fallback={<Doc name={params.slug ?? ''} />}>
    <Match when={page() === '/'}><Home /></Match>
    <Match when={page() === '/pricing'}><Pricing /></Match>
    <Match when={page() === '/studio'}><Studio /></Match>
    <Match when={page() === '/sign-in'}><SignIn /></Match>
    <Match when={page() === '/docs'}><Doc name="guide/getting-started" index /></Match>
    <Match when={page().startsWith('/docs/')}><Doc name={page().slice(6)} legacyDocs /></Match>
  </Switch>;
}
