export const languages = {
  en: 'English', es: 'Español', fr: 'Français', de: 'Deutsch', it: 'Italiano', 'pt-BR': 'Português (Brasil)',
  ja: '日本語', ko: '한국어', 'zh-TW': '繁體中文', 'zh-CN': '简体中文',
} as const;
export type Locale = keyof typeof languages;
export const locales = Object.keys(languages) as Locale[];

export function localeFromPath(path: string): Locale {
  const prefix = path.split(/[?#]/, 1)[0].split('/').find(Boolean)?.toLowerCase();
  if (prefix === 'zh-hant') return 'zh-TW';
  return locales.find(lang => lang.toLowerCase() === prefix) ?? 'en';
}

export function basePath(path: string) {
  const parts = path.split(/[?#]/, 1)[0].split('/').filter(Boolean);
  if (localeFromPath(path) !== 'en') parts.shift();
  return '/' + parts.join('/');
}
