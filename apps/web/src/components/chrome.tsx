import { strings } from '@/lib/funnel-copy';
import { languages, locales, type Locale } from '@/lib/locale-registry';
import { CampaignLink } from '@/lib/attribution-link';
import { ArrowUpRight, Braces, Globe, Menu } from 'lucide-solid';
import { GithubMark } from './github-mark';
import { useLocation } from '@solidjs/router';
import { For } from 'solid-js';
import { useCookieConsent } from './cookie-consent';
import { SessionAction } from './session';
import { languageSwitchQuery, languageSwitchTarget, localeFromPath, localizedPath } from '@/lib/marketing-locale';

const links = [['Studio', '/studio'], ['Docs', '/docs'], ['Comparisons', '/vs'], ['Pricing', '/pricing']] as const;

export function Header() {
  const route = useLocation();
  const locale = () => localeFromPath(route.pathname);
  const zh = () => locale() === 'zh-TW';
  const label = (text: string) => {
    const t = strings[locale()];
    return text === 'Studio' ? t.studio : text === 'Pricing' ? t.pricing : text === 'Docs' ? t.docs : zh() ? '工具比較' : text;
  };
  const target = (lang: Locale) => {
    const path = languageSwitchTarget(route.pathname, lang) ?? localizedPath('/', lang);
    const query = languageSwitchQuery(route.pathname, route.search, lang);
    return query ? path + '?' + query : path;
  };
  return (
    <header class="site-header">
      <div class="wrap header-row">
        <CampaignLink href="/" class="brand" aria-label={zh() ? 'Anymd 首頁' : 'Anymd home'}><span><Braces size={20} strokeWidth={2.4} /></span>anymd<span class="brand-dot">.</span></CampaignLink>
        <nav aria-label={zh() ? '主要導覽' : 'Main'} class="main-nav"><For each={links}>{([text, href]) => <CampaignLink href={href}>{label(text)}</CampaignLink>}</For></nav>
        <div class="header-actions">
          <a href="https://github.com/SylphxAI/anymd" class="github-header" aria-label={zh() ? 'Anymd 的 GitHub 儲存庫' : 'Anymd GitHub repository'}><GithubMark size={18} /></a>
          <details class="locale-picker">
            <summary class="language-switch" aria-label="Language"><Globe size={15} aria-hidden="true" />{locale()}</summary>
            <div class="locale-options"><For each={locales}>{lang =>
              <CampaignLink href={target(lang)} rel="external" lang={lang} hreflang={lang} aria-current={lang === locale() ? 'true' : undefined}
                onClick={event => event.currentTarget.closest('details')?.removeAttribute('open')}>{languages[lang]}</CampaignLink>
            }</For></div>
          </details>
          <SessionAction />
          <details class="mobile-menu"><summary aria-label={zh() ? '開啟導覽選單' : 'Open navigation'}><Menu size={22} /></summary><nav aria-label={zh() ? '行動版導覽' : 'Mobile'}><For each={links}>{([text, href]) => <CampaignLink href={href} onClick={(event) => {
            if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.altKey && !event.ctrlKey && !event.shiftKey) {
              event.currentTarget.closest('details')?.removeAttribute('open');
            }
          }}>{label(text)}</CampaignLink>}</For></nav></details>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  const cookies = useCookieConsent();
  const route = useLocation();
  const locale = () => localeFromPath(route.pathname);
  const zh = () => locale() === 'zh-TW';
  return (
    <footer class="site-footer"><div class="wrap footer-row">
      <div><CampaignLink class="brand" href="/"><span><Braces size={18} /></span>anymd<span class="brand-dot">.</span></CampaignLink><p>{zh() ? '讀取文件，輸出 Markdown' : 'Documents in. Markdown out.'}</p></div>
      <div class="footer-links"><CampaignLink href="/docs">{strings[locale()].docs}</CampaignLink><CampaignLink href="/vs">{zh() ? '工具比較' : 'Comparisons'}</CampaignLink><CampaignLink href="/privacy">{zh() ? '隱私權' : 'Privacy'}</CampaignLink><button class="footer-cookie" type="button" onClick={event => cookies.open(event.currentTarget)}>{strings[locale()].cookies}</button><CampaignLink href="/legal/pro-terms">{zh() ? 'Pro 條款' : 'Pro terms'}</CampaignLink><a href="https://github.com/SylphxAI/anymd">GitHub <ArrowUpRight size={13} /></a><a href="https://pypi.org/project/anymd/">PyPI <ArrowUpRight size={13} /></a></div>
    </div></footer>
  );
}
